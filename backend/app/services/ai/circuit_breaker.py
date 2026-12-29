import datetime
import logging
import threading
import time
from typing import Any, Dict, Optional
from sqlalchemy import update
from sqlalchemy.orm import Session

from app.core.database import SessionLocal
from app.models.provider_quota import ProviderRuntimeState

logger = logging.getLogger(__name__)


class CircuitBreaker:
    """
    Thread-safe and PostgreSQL-backed circuit breaker with sliding failure counts,
    cooldown recovery, and persistent atomic daily budget accounting to safeguard free-tier quotas
    across worker restarts and concurrent worker processes.
    """

    STATE_CLOSED = "CLOSED"
    STATE_OPEN = "OPEN"
    STATE_HALF_OPEN = "HALF_OPEN"

    def __init__(
        self,
        provider_name: str,
        failure_threshold: int = 3,
        recovery_timeout_sec: float = 60.0,
        daily_budget: int = 200
    ):
        self.provider_name = provider_name
        self.failure_threshold = failure_threshold
        self.recovery_timeout_sec = recovery_timeout_sec
        self.daily_budget = daily_budget

        self._state = self.STATE_CLOSED
        self._consecutive_failures = 0
        self._last_state_change = time.time()
        self._last_failure_reason: Optional[str] = None
        self._last_attempt_time: Optional[float] = None

        # Daily budget tracking (in-memory cache)
        self._current_date: str = datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%d")
        self._daily_requests: int = 0

        self._lock = threading.Lock()

    def _today_utc(self) -> str:
        return datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%d")

    def _check_and_reset_day_memory(self) -> None:
        today = self._today_utc()
        if today != self._current_date:
            self._current_date = today
            self._daily_requests = 0

    def _get_or_create_db_state(self, db: Session, for_update: bool = False) -> ProviderRuntimeState:
        today = self._today_utc()
        query = db.query(ProviderRuntimeState).filter_by(provider=self.provider_name)
        if for_update:
            query = query.with_for_update()
        state = query.first()

        if not state:
            state = ProviderRuntimeState(
                provider=self.provider_name,
                date_utc=today,
                daily_requests=0,
                daily_budget=self.daily_budget,
                circuit_state=self._state,
                consecutive_failures=self._consecutive_failures,
                last_failure_reason=self._last_failure_reason,
                last_state_change=self._last_state_change,
                last_attempt_time=self._last_attempt_time
            )
            db.add(state)
            db.commit()

        # Handle UTC daily rollover
        if state.date_utc != today:
            state.date_utc = today
            state.daily_requests = 0
            db.commit()

        return state

    def is_budget_exhausted(self, db: Optional[Session] = None) -> bool:
        if db is not None:
            try:
                state = self._get_or_create_db_state(db, for_update=False)
                return state.daily_requests >= self.daily_budget
            except Exception as e:
                logger.error(f"Failed to check budget in DB for {self.provider_name}: {e}. Failing safe (treating budget as exhausted).")
                return True

        with self._lock:
            self._check_and_reset_day_memory()
            return self._daily_requests >= self.daily_budget

    def can_attempt(self, db: Optional[Session] = None) -> bool:
        """Determines if a request can be dispatched to this provider."""
        # Check DB-backed state if available
        if db is not None:
            try:
                state = self._get_or_create_db_state(db, for_update=False)
                # Synchronize in-memory
                with self._lock:
                    self._current_date = state.date_utc
                    self._daily_requests = state.daily_requests
                    self._state = state.circuit_state
                    self._consecutive_failures = state.consecutive_failures

                if state.daily_requests >= self.daily_budget:
                    logger.info(
                        f"Provider {self.provider_name} daily budget exhausted "
                        f"({state.daily_requests}/{self.daily_budget})."
                    )
                    return False

                now = time.time()
                last_change = state.last_state_change or now
                if state.circuit_state == self.STATE_CLOSED:
                    return True
                elif state.circuit_state == self.STATE_OPEN:
                    if (now - last_change) >= self.recovery_timeout_sec:
                        state.circuit_state = self.STATE_HALF_OPEN
                        state.last_state_change = now
                        db.commit()
                        with self._lock:
                            self._state = self.STATE_HALF_OPEN
                        logger.info(f"Circuit breaker for {self.provider_name} entering HALF_OPEN probe state.")
                        return True
                    return False
                elif state.circuit_state == self.STATE_HALF_OPEN:
                    return True

            except Exception as err:
                logger.error(
                    f"Error checking persistent circuit breaker for {self.provider_name}: {err}. "
                    f"Failing safe (blocking provider attempts until database is healthy)."
                )
                return False

        # In-memory fallback
        with self._lock:
            self._check_and_reset_day_memory()

            if self._daily_requests >= self.daily_budget:
                logger.info(
                    f"Provider {self.provider_name} daily budget exhausted "
                    f"({self._daily_requests}/{self.daily_budget})."
                )
                return False

            now = time.time()
            if self._state == self.STATE_CLOSED:
                return True

            if self._state == self.STATE_OPEN:
                if (now - self._last_state_change) >= self.recovery_timeout_sec:
                    self._state = self.STATE_HALF_OPEN
                    logger.info(
                        f"Circuit breaker for {self.provider_name} entering HALF_OPEN probe state."
                    )
                    return True
                return False

            if self._state == self.STATE_HALF_OPEN:
                return True

            return False

    def reserve_attempt(self, db: Optional[Session] = None) -> bool:
        """
        Atomically checks and reserves an attempt towards the daily budget.
        Returns True if reservation succeeded, False if budget was exhausted.
        """
        now = time.time()
        today = self._today_utc()

        with self._lock:
            self._check_and_reset_day_memory()

            if db is not None:
                try:
                    # Ensure provider state row exists
                    row = db.query(ProviderRuntimeState).filter_by(provider=self.provider_name).first()
                    if not row:
                        row = ProviderRuntimeState(
                            provider=self.provider_name,
                            date_utc=today,
                            daily_requests=0,
                            daily_budget=self.daily_budget,
                            circuit_state=self._state,
                            consecutive_failures=self._consecutive_failures
                        )
                        db.add(row)
                        db.commit()
                    elif row.date_utc != today:
                        row.date_utc = today
                        row.daily_requests = 0
                        db.commit()

                    # Atomic conditional increment
                    stmt = (
                        update(ProviderRuntimeState)
                        .where(
                            ProviderRuntimeState.provider == self.provider_name,
                            ProviderRuntimeState.date_utc == today,
                            ProviderRuntimeState.daily_requests < self.daily_budget
                        )
                        .values(
                            daily_requests=ProviderRuntimeState.daily_requests + 1,
                            last_attempt_time=now
                        )
                    )
                    result = db.execute(stmt)
                    db.commit()

                    if result.rowcount > 0:
                        self._daily_requests += 1
                        self._last_attempt_time = now
                        return True
                    else:
                        return False
                except Exception as e:
                    logger.error(f"Database quota reservation error for {self.provider_name}: {e}. Failing safe (reservation rejected).")
                    db.rollback()
                    return False

            # In-memory fallback (used only when db is None)
            if self._daily_requests >= self.daily_budget:
                return False
            self._daily_requests += 1
            self._last_attempt_time = now
            return True

    def record_attempt(self) -> None:
        """Registers a dispatched attempt towards daily budget (in-memory compatibility)."""
        with self._lock:
            self._check_and_reset_day_memory()
            self._daily_requests += 1
            self._last_attempt_time = time.time()

    def record_success(self, db: Optional[Session] = None) -> None:
        """Records a successful response, resetting circuit breaker to CLOSED."""
        now = time.time()
        if db is not None:
            try:
                state = self._get_or_create_db_state(db, for_update=True)
                state.consecutive_failures = 0
                state.circuit_state = self.STATE_CLOSED
                state.last_failure_reason = None
                state.last_state_change = now
                db.commit()
            except Exception as e:
                logger.warning(f"Failed to record success in DB for {self.provider_name}: {e}")
                db.rollback()

        with self._lock:
            self._consecutive_failures = 0
            self._state = self.STATE_CLOSED
            self._last_failure_reason = None
            self._last_state_change = now

    def record_failure(self, reason: str, is_permanent: bool = False, db: Optional[Session] = None) -> None:
        """
        Records an execution failure.
        Permanent errors (e.g. invalid auth, invalid model) trip the breaker immediately.
        Transient errors trip after consecutive failure threshold.
        """
        now = time.time()
        tripped = False

        with self._lock:
            self._consecutive_failures += 1
            self._last_failure_reason = reason
            self._last_state_change = now

            if is_permanent or self._consecutive_failures >= self.failure_threshold:
                self._state = self.STATE_OPEN
                tripped = True
                logger.warning(
                    f"Circuit breaker TRIPPED to OPEN for provider {self.provider_name}. "
                    f"Failures: {self._consecutive_failures}, Reason: {reason}"
                )

        if db is not None:
            try:
                state = self._get_or_create_db_state(db, for_update=True)
                state.consecutive_failures = self._consecutive_failures
                state.last_failure_reason = reason[:255] if reason else None
                state.last_state_change = now
                if tripped:
                    state.circuit_state = self.STATE_OPEN
                db.commit()
            except Exception as e:
                logger.warning(f"Failed to record failure in DB for {self.provider_name}: {e}")
                db.rollback()

    def get_status(self, db: Optional[Session] = None) -> Dict[str, Any]:
        """Returns non-sensitive health, circuit state, and quota metrics."""
        if db is not None:
            try:
                state = self._get_or_create_db_state(db, for_update=False)
                return {
                    "provider": self.provider_name,
                    "circuit_state": state.circuit_state,
                    "consecutive_failures": state.consecutive_failures,
                    "daily_requests": state.daily_requests,
                    "daily_budget": state.daily_budget,
                    "budget_exhausted": state.daily_requests >= state.daily_budget,
                    "last_failure_reason": state.last_failure_reason,
                    "last_attempt_timestamp": state.last_attempt_time
                }
            except Exception as e:
                logger.warning(f"Failed to get status from DB for {self.provider_name}: {e}")

        with self._lock:
            self._check_and_reset_day_memory()
            return {
                "provider": self.provider_name,
                "circuit_state": self._state,
                "consecutive_failures": self._consecutive_failures,
                "daily_requests": self._daily_requests,
                "daily_budget": self.daily_budget,
                "budget_exhausted": self._daily_requests >= self.daily_budget,
                "last_failure_reason": self._last_failure_reason,
                "last_attempt_timestamp": self._last_attempt_time
            }

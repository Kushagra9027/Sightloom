import logging
import os
import signal
import sys
import threading
import time
import uuid
from typing import Optional
from fastapi import BackgroundTasks

from app.core.database import SessionLocal
from app.services.prediction_job_service import PredictionJobService

logger = logging.getLogger("sightloom.prediction_worker")


class PredictionWorker:
    """
    Independent, persistent database-backed queue worker.
    Implements bounded polling, atomic job claims, leases, heartbeat renewal,
    crash/abandonment recovery, and outbox artifact cleanup.
    """

    def __init__(
        self,
        worker_id: Optional[str] = None,
        poll_interval_seconds: float = 2.0,
        lease_duration_seconds: int = 300,
        cleanup_interval_seconds: float = 60.0,
        session_factory=None
    ):
        self.worker_id = worker_id or f"worker-{os.getpid()}-{uuid.uuid4().hex[:6]}"
        self.poll_interval = poll_interval_seconds
        self.lease_duration = lease_duration_seconds
        self.cleanup_interval = cleanup_interval_seconds
        self.session_factory = session_factory or SessionLocal
        self._stop_event = threading.Event()
        self._last_maintenance_time = 0.0

    def stop(self) -> None:
        """Signals the worker loop to stop gracefully."""
        logger.info(f"Worker {self.worker_id} received stop signal.")
        self._stop_event.set()

    @property
    def is_stopped(self) -> bool:
        return self._stop_event.is_set()

    def run_maintenance(self, db) -> None:
        """Periodically recovers stale jobs and processes pending artifact cleanup tasks."""
        now = time.time()
        if now - self._last_maintenance_time >= self.cleanup_interval:
            self._last_maintenance_time = now
            try:
                # 1. Recover or fail stale/crashed jobs
                reclaimed, failed = PredictionJobService.reclaim_or_fail_stale_jobs(
                    db=db,
                    lease_timeout_seconds=self.lease_duration
                )
                if reclaimed > 0 or failed > 0:
                    logger.info(f"[{self.worker_id}] Maintenance: reclaimed {reclaimed} jobs, failed {failed} jobs.")

                # 2. Process outbox artifact cleanup queue
                cleaned = PredictionJobService.process_pending_cleanup_tasks(db=db)
                if cleaned > 0:
                    logger.info(f"[{self.worker_id}] Maintenance: processed {cleaned} artifact cleanup tasks.")

                # 3. Reconcile orphan artifacts across active tenant workspaces
                from app.models.dataset import Dataset
                active_ws_ids = [row[0] for row in db.query(Dataset.workspace_id).distinct().all() if row[0]]
                for ws_id in active_ws_ids:
                    PredictionJobService.reconcile_workspace_orphans(workspace_id=ws_id, db=db, max_age_seconds=300.0)
            except Exception as e:
                logger.error(f"[{self.worker_id}] Maintenance routine error: {e}")

    def run_single_step(self) -> bool:
        """
        Executes one polling step.
        Returns True if a job was claimed and executed, False if queue was empty.
        """
        db = self.session_factory()
        try:
            self.run_maintenance(db)

            # Atomically claim the next queued job
            job = PredictionJobService.claim_next_queued_job(
                worker_id=self.worker_id,
                db=db,
                lease_duration_seconds=self.lease_duration
            )

            if not job:
                return False

            job_id = job.id
            logger.info(f"[{self.worker_id}] Claimed job {job_id} (dataset {job.dataset_id}). Executing pipeline...")

            # Run training pipeline
            PredictionJobService.run_prediction_job(
                job_id=job_id,
                db=db,
                worker_id=self.worker_id,
                session_factory=self.session_factory
            )
            logger.info(f"[{self.worker_id}] Finished processing job {job_id}.")
            return True

        except Exception as e:
            logger.exception(f"[{self.worker_id}] Unhandled error during worker polling cycle: {e}")
            return False
        finally:
            db.close()

    def run(self) -> None:
        """Main durable polling loop."""
        logger.info(f"Starting PredictionWorker [{self.worker_id}]...")
        while not self._stop_event.is_set():
            executed = self.run_single_step()
            if not executed and not self._stop_event.is_set():
                self._stop_event.wait(self.poll_interval)
        logger.info(f"PredictionWorker [{self.worker_id}] stopped cleanly.")


def execute_prediction_job_task(job_id: str) -> None:
    """
    Task worker executing a specific prediction job with its own dedicated database session.
    Used for synchronous test runs or direct dispatch.
    """
    db = SessionLocal()
    try:
        worker_id = f"worker-direct-{uuid.uuid4().hex[:6]}"
        logger.info(f"Direct worker beginning execution for prediction job {job_id}")
        PredictionJobService.run_prediction_job(job_id=job_id, db=db, worker_id=worker_id)
    except Exception as e:
        logger.exception(f"Direct worker encountered unhandled error in prediction job {job_id}: {e}")
    finally:
        db.close()


def dispatch_prediction_job_async(
    job_id: str,
    background_tasks: Optional[BackgroundTasks] = None
) -> None:
    """
    Triggers asynchronous job execution.
    In production with independent workers, jobs are picked up via database queue polling.
    For local development or test environments, also triggers background execution.
    """
    if background_tasks is not None:
        background_tasks.add_task(execute_prediction_job_task, job_id)
    else:
        thread = threading.Thread(
            target=execute_prediction_job_task,
            args=(job_id,),
            daemon=True,
            name=f"PredictionWorker-{job_id[:8]}"
        )
        thread.start()


if __name__ == "__main__":
    # Configure logging for standalone CLI worker process
    logging.basicConfig(
        level=logging.INFO,
        format="%(asctime)s [%(levelname)s] [PredictionWorker] %(message)s"
    )

    worker = PredictionWorker()

    def signal_handler(sig, frame):
        logger.info(f"Received shutdown signal ({sig}). Stopping worker...")
        worker.stop()

    signal.signal(signal.SIGINT, signal_handler)
    signal.signal(signal.SIGTERM, signal_handler)

    logger.info("Sightloom Prediction Worker daemon starting...")
    worker.run()

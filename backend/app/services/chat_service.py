import json
import logging
import re
import threading
import time
from typing import Any, List, Optional, Tuple
from fastapi import HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.analytics.assistant.assistant_utils import (
    disarm_prompt_injections,
    extract_compact_dataset_schema,
    generate_suggested_questions,
)
from app.analytics.assistant.query_executor import execute_query_plan
from app.analytics.assistant.query_planner import plan_user_query
from app.analytics.assistant.query_validator import validate_query_plan
from app.analytics.assistant.result_formatter import explain_execution_result
from app.analytics.ingestion import load_dataset_overrides
from app.analytics.profiling import load_dataset_safe
from app.api.deps import get_verified_dataset
from app.core.config import settings
from app.models.ai_usage import AIUsageLog
from app.models.chat import ChatMessage, ChatSession
from app.models.dataset import Dataset
from app.models.user import User
from app.schemas.chat import (
    AnalyticalOperation,
    AskQuestionRequest,
    ChatMessageResponse,
    ChatSessionListItem,
    ConversationMessageResponse,
    ExecutionResult,
    UserIntent,
)
from app.services.ai_cache import check_user_ai_rate_limit
from app.services.storage import get_storage_service

logger = logging.getLogger(__name__)

# High-performance in-memory cache for loaded DataFrames and schema metadata
_DATASET_CACHE = {}
_CACHE_LOCK = threading.RLock()
_CACHE_TTL_SECONDS = 300  # 5 minutes
_MAX_QUESTION_CHARS = 2000


def clear_chat_dataset_cache(dataset_id: Optional[int] = None) -> None:
    """Evicts cached chat DataFrames for a dataset (or all datasets)."""
    with _CACHE_LOCK:
        if dataset_id is None:
            _DATASET_CACHE.clear()
            return
        keys = [k for k in list(_DATASET_CACHE.keys()) if len(k) >= 2 and k[1] == dataset_id]
        for k in keys:
            _DATASET_CACHE.pop(k, None)


def _validate_question_text(raw: str) -> str:
    clean = (raw or "").strip()
    if not clean:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Question cannot be empty.")
    if len(clean) > _MAX_QUESTION_CHARS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Question exceeds maximum length of {_MAX_QUESTION_CHARS} characters.",
        )
    return clean


def _build_sanitized_history(session: ChatSession, exclude_msg_id: Any = None) -> List[dict]:
    ordered = sorted(
        list(session.messages or []),
        key=lambda m: (getattr(m, "created_at", None) or 0, str(getattr(m, "id", ""))),
    )
    prior = [m for m in ordered if m.id != exclude_msg_id][-6:]
    out: List[dict] = []
    for m in prior:
        entry: Dict[str, Any] = {
            "role": m.role,
            "content": disarm_prompt_injections(str(m.content or "")),
        }
        if m.role == "assistant" and isinstance(getattr(m, "query_plan", None), dict):
            entry["query_plan"] = m.query_plan
        out.append(entry)
    return out


def get_cached_dataset_and_schema(dataset: Dataset, storage) -> Tuple[Any, dict]:
    """
    Returns (df, schema_info) from in-memory cache if available and fresh.
    Keys cleanly on workspace_id, dataset_id, stored_path, row_count, and overrides signature.
    """
    now = time.time()
    overrides = load_dataset_overrides(dataset.id)
    ovr_sig = json.dumps(overrides or {}, sort_keys=True, default=str)
    cache_key = (
        int(getattr(dataset, "workspace_id", 0) or 0),
        int(dataset.id),
        dataset.stored_path,
        getattr(dataset, "row_count", 0),
        hash(ovr_sig),
    )

    with _CACHE_LOCK:
        if cache_key in _DATASET_CACHE:
            entry = _DATASET_CACHE[cache_key]
            if (now - entry["timestamp"]) < _CACHE_TTL_SECONDS:
                return entry["df"], entry["schema_info"]

    # Cache miss: load from storage with dataset overrides and extract schema
    file_path = storage.get_accessible_path(dataset.stored_path)
    df, _ = load_dataset_safe(file_path, dataset.file_type, dataset_id=dataset.id, overrides=overrides)
    schema_info = extract_compact_dataset_schema(df)

    with _CACHE_LOCK:
        if len(_DATASET_CACHE) > 20:
            oldest_key = min(_DATASET_CACHE.keys(), key=lambda k: _DATASET_CACHE[k]["timestamp"])
            _DATASET_CACHE.pop(oldest_key, None)

        _DATASET_CACHE[cache_key] = {
            "df": df,
            "schema_info": schema_info,
            "timestamp": now
        }

    return df, schema_info


def create_chat_session(
    db: Session,
    user: User,
    dataset_id: int,
    title: Optional[str] = None
) -> ChatSession:
    """Creates a new conversational analysis session for a verified dataset."""
    dataset = get_verified_dataset(dataset_id, user, db)

    session_title = title.strip() if title and title.strip() else "New Analysis"
    session = ChatSession(
        user_id=user.id,
        workspace_id=dataset.workspace_id,
        dataset_id=dataset.id,
        title=session_title
    )
    db.add(session)
    db.commit()
    db.refresh(session)
    return session


def list_chat_sessions(
    db: Session,
    user: User,
    dataset_id: int
) -> List[ChatSessionListItem]:
    """Lists all chat sessions belonging to the user for a specific dataset."""
    dataset = get_verified_dataset(dataset_id, user, db)

    # Subquery for message counts
    count_subq = (
        select(
            ChatMessage.session_id,
            func.count(ChatMessage.id).label("msg_count")
        )
        .group_by(ChatMessage.session_id)
        .subquery()
    )

    query = (
        select(ChatSession, func.coalesce(count_subq.c.msg_count, 0))
        .outerjoin(count_subq, ChatSession.id == count_subq.c.session_id)
        .where(
            ChatSession.dataset_id == dataset.id,
            ChatSession.user_id == user.id
        )
        .order_by(ChatSession.updated_at.desc())
    )

    results = db.execute(query).all()
    session_items = []
    for sess, msg_cnt in results:
        session_items.append(ChatSessionListItem(
            id=sess.id,
            dataset_id=sess.dataset_id,
            workspace_id=sess.workspace_id,
            title=sess.title,
            message_count=int(msg_cnt),
            created_at=sess.created_at,
            updated_at=sess.updated_at
        ))

    return session_items


def get_chat_session(
    db: Session,
    user: User,
    session_id: str
) -> ChatSession:
    """
    Retrieves a single chat session with all messages.
    Enforces strict user and workspace tenant isolation.
    """
    session = db.query(ChatSession).filter(
        ChatSession.id == session_id,
        ChatSession.user_id == user.id
    ).first()

    if not session:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Chat session not found or access denied."
        )

    return session


def delete_chat_session(
    db: Session,
    user: User,
    session_id: str
) -> bool:
    """Deletes a chat session and cascades to all its messages."""
    session = db.query(ChatSession).filter(
        ChatSession.id == session_id,
        ChatSession.user_id == user.id
    ).first()

    if not session:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Chat session not found or access denied."
        )

    db.delete(session)
    db.commit()
    return True


def ask_dataset_question(
    db: Session,
    user: User,
    dataset_id: int,
    request: AskQuestionRequest
) -> ChatMessageResponse:
    """
    Orchestrates Ask Sightloom Conversational Analytics Engine:
    1. Authenticates & verifies tenant dataset access
    2. Enforces hourly per-user AI rate limit
    3. Manages persistent session & conversational context
    4. Extracts compact dataset schema (privacy perimeter)
    5. Dispatches planning pass to multi-provider AI router
    6. Validates structured query plan against DataFrame
    7. Executes query deterministically in Python/Pandas
    8. Synthesizes conversational explanation grounded exclusively in facts
    9. Persists messages & AI usage logs
    """
    # 1. Tenant dataset verification
    dataset = get_verified_dataset(dataset_id, user, db)

    # 2. Hourly user AI quota check
    is_allowed, hourly_count = check_user_ai_rate_limit(user.id, db)
    if not is_allowed:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=(
                f"Hourly AI analysis quota reached ({hourly_count}/{settings.AI_REQUESTS_PER_USER_PER_HOUR}). "
                "Please wait before submitting additional questions."
            )
        )

    clean_question = _validate_question_text(request.question)

    # 3. Session resolution
    session: Optional[ChatSession] = None
    if request.session_id:
        session = db.query(ChatSession).filter(
            ChatSession.id == request.session_id,
            ChatSession.dataset_id == dataset.id,
            ChatSession.user_id == user.id
        ).first()
        if not session:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Specified chat session not found for this dataset."
            )
    else:
        # Create a new session automatically
        clean_title = clean_question[:40]
        if len(clean_question) > 40:
            clean_title += "..."
        session = ChatSession(
            user_id=user.id,
            workspace_id=dataset.workspace_id,
            dataset_id=dataset.id,
            title=clean_title or "New Analysis"
        )
        db.add(session)
        db.commit()
        db.refresh(session)

    # 4. Save User Message
    user_msg = ChatMessage(
        session_id=session.id,
        role="user",
        content=clean_question,
        status="completed"
    )
    db.add(user_msg)
    db.commit()

    # 5. Fast cached dataset and schema loading (<1ms on cache hit)
    storage = get_storage_service()
    df, schema_info = get_cached_dataset_and_schema(dataset, storage)

    # 7. Conversational context (exclude just-saved user_msg, sanitized against injections)
    recent_msgs = _build_sanitized_history(session, exclude_msg_id=user_msg.id)

    # 8. Query Planning
    plan = plan_user_query(clean_question, schema_info, recent_msgs, db=db)

    # 9. Query Validation
    is_valid, validation_err, resolved_plan = validate_query_plan(plan, df)

    # 10. Query Execution & Explanation
    if not is_valid:
        resolved_plan = plan
        execution_result = ExecutionResult(
            operation=plan.operation.value,
            columns_used=[],
            summary_metric=None,
            metric_name=None,
            data_points=[],
            row_count_analyzed=0,
            is_empty=True,
            execution_time_ms=0.0,
            formatted_insights=[]
        )
        explanation_content = validation_err or "I was unable to analyze this question with the available dataset columns."
        msg_status = "error"
    else:
        execution_result = execute_query_plan(df, resolved_plan)
        explanation_content = explain_execution_result(
            question=request.question,
            plan=resolved_plan,
            result=execution_result,
            db=db,
            schema_info=schema_info,
            recent_messages=recent_msgs
        )
        if resolved_plan.operation == AnalyticalOperation.CLARIFICATION_NEEDED:
            msg_status = resolved_plan.intent.value if resolved_plan.intent else "clarification_needed"
        elif resolved_plan.operation == AnalyticalOperation.UNSUPPORTED:
            msg_status = "unsupported"
        else:
            msg_status = "success"

    # Contextual recommendation questions tailored to this dataset and filtered against asked history
    asked_questions = [
        m.content.strip()
        for m in session.messages
        if m.role == "user"
    ]
    if request.question.strip() not in asked_questions:
        asked_questions.append(request.question.strip())

    suggested_questions = generate_suggested_questions(
        schema_info,
        resolved_plan,
        asked_questions=asked_questions
    )
    plan_dict = resolved_plan.model_dump()
    plan_dict["suggested_questions"] = suggested_questions

    # 11. Log AI usage safely without hardcoded dummy token estimates
    try:
        is_det = msg_status in ("clarification", "clarification_needed", "greeting", "platform_help", "general_conversation", "unsupported", "error")
        usage_log = AIUsageLog(
            user_id=user.id,
            workspace_id=dataset.workspace_id,
            dataset_id=dataset.id,
            provider="deterministic_engine" if is_det else "provider_router",
            model="deterministic" if is_det else "router",
            fallback_used=(msg_status != "success"),
            status="success" if msg_status == "success" else "fallback",
            execution_time_ms=execution_result.execution_time_ms
        )
        db.add(usage_log)
    except Exception as log_err:
        logger.warning(f"Failed to record AIUsageLog: {log_err}")

    # 12. Save Assistant Message
    assistant_msg = ChatMessage(
        session_id=session.id,
        role="assistant",
        content=explanation_content,
        query_plan=plan_dict,
        execution_result=execution_result.model_dump(),
        status=msg_status,
        provider_used="multi_provider",
        model_used="router",
        execution_time_ms=execution_result.execution_time_ms
    )
    db.add(assistant_msg)

    # Update session timestamp
    session.updated_at = func.now()
    db.commit()
    db.refresh(assistant_msg)

    return ChatMessageResponse.model_validate(assistant_msg)


_PLACEHOLDER_TITLES = {
    "",
    "new analysis",
    "new conversation",
    "untitled analysis",
    "untitled conversation",
}


def _humanize_col(name: str) -> str:
    return " ".join(part.capitalize() for part in str(name).replace("_", " ").replace("-", " ").split())


def _generate_conversation_title(
    question: str,
    plan: Any = None,
    execution_result: Any = None,
) -> str:
    """
    Generates a concise, human-readable 2-5 word thread title from the user's question
    and resolved analytical operation without spending an extra LLM call.
    """
    op = getattr(getattr(plan, "operation", None), "value", None) or ""
    cols = list(getattr(execution_result, "columns_used", None) or [])
    if not cols and getattr(plan, "target_column", None):
        cols = [plan.target_column]

    pretty_cols = [_humanize_col(c) for c in cols[:2] if c]

    if op == "correlation" and len(pretty_cols) >= 2:
        return f"{pretty_cols[0]} & {pretty_cols[1]} Correlation"
    if op == "outlier_summary" and pretty_cols:
        return f"Outliers in {pretty_cols[0]}"
    if op == "distribution_summary" and pretty_cols:
        return f"{pretty_cols[0]} Distribution"
    if op == "highest_lowest_groups" and pretty_cols:
        return f"Top {pretty_cols[0]} Breakdown"
    if op == "group_by_aggregation" and len(pretty_cols) >= 2:
        return f"{pretty_cols[0]} by {pretty_cols[1]}"
    if op == "count" and not cols:
        return "Dataset Row Count"
    if op in ("missing_count", "missing_percentage"):
        return f"Missing Values in {pretty_cols[0]}" if pretty_cols else "Missing Values Check"
    if op == "duplicate_count":
        return "Duplicate Rows Check"
    if op in ("mean", "median", "sum", "min", "max", "std", "var") and pretty_cols:
        op_label = {
            "mean": "Average",
            "median": "Median",
            "sum": "Total",
            "min": "Minimum",
            "max": "Maximum",
            "std": "Std Dev of",
            "var": "Variance of",
        }[op]
        return f"{op_label} {pretty_cols[0]}"
    if op in ("time_aggregation", "trend_summary", "period_over_period") and pretty_cols:
        return f"{pretty_cols[0]} Trend"

    cleaned = (question or "").strip().strip("?!.,;:")
    cleaned = cleaned.replace("_", " ")
    for prefix in (
        "what are the ",
        "what is the ",
        "what are ",
        "what is ",
        "are there any ",
        "are there ",
        "can you ",
        "could you ",
        "please ",
        "show me the ",
        "show me ",
        "tell me about ",
        "give me ",
        "how many ",
        "which ",
    ):
        if cleaned.lower().startswith(prefix):
            cleaned = cleaned[len(prefix):].strip()
            break

    words = cleaned.split()[:5]
    if not words:
        return "New Analysis"
    title = " ".join(w.capitalize() if w.islower() else w for w in words)
    return title[:44].rstrip() + ("..." if len(" ".join(cleaned.split())) > 44 else "")


def rename_chat_session(
    db: Session,
    user: User,
    dataset_id: int,
    session_id: str,
    title: str,
) -> ChatSession:
    """Renames an existing conversation belonging to the authenticated user and dataset."""
    dataset = get_verified_dataset(dataset_id, user, db)
    session = db.query(ChatSession).filter(
        ChatSession.id == session_id,
        ChatSession.dataset_id == dataset.id,
        ChatSession.user_id == user.id,
    ).first()
    if not session:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Conversation not found or access denied."
        )
    clean_title = (title or "").strip()[:120]
    if not clean_title:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Conversation title cannot be empty."
        )
    session.title = clean_title
    session.updated_at = func.now()
    db.commit()
    db.refresh(session)
    return session


def send_conversation_message(
    db: Session,
    user: User,
    dataset_id: int,
    conversation_id: str,
    message_text: str
) -> ConversationMessageResponse:
    """
    Handles POST /datasets/{dataset_id}/chat/conversations/{conversation_id}/messages.
    Executes the analytical pipeline within the target conversation and returns a structured
    response containing user_message, assistant_message, query_plan, execution_result,
    supporting_evidence, limitations, and timestamp.
    """
    # 1. Tenant dataset verification
    dataset = get_verified_dataset(dataset_id, user, db)

    # 2. Conversation existence and tenant authorization
    session = db.query(ChatSession).filter(
        ChatSession.id == conversation_id,
        ChatSession.dataset_id == dataset.id,
        ChatSession.user_id == user.id
    ).first()
    if not session:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Conversation not found or access denied."
        )

    # 3. User AI rate limit
    is_allowed, hourly_count = check_user_ai_rate_limit(user.id, db)
    if not is_allowed:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=(
                f"Hourly AI analysis quota reached ({hourly_count}/{settings.AI_REQUESTS_PER_USER_PER_HOUR}). "
                "Please wait before submitting additional questions."
            )
        )

    clean_question = _validate_question_text(message_text)

    # 4. Save User Message
    user_msg = ChatMessage(
        session_id=session.id,
        role="user",
        content=clean_question,
        status="completed"
    )
    db.add(user_msg)
    db.commit()

    # Fast-path for account identity questions ("what is my name", "who am i", "what is my email")
    q_norm = re.sub(r"[^a-z0-9\s]", "", clean_question.lower()).strip()
    is_name_q = bool(
        re.fullmatch(
            r"(what\s+(is|s)\s+my\s+name|whats\s+my\s+name|tell\s+me\s+my\s+name|who\s+am\s+i|do\s+you\s+know\s+my\s+name|my\s+name)",
            q_norm,
        )
    )
    is_email_q = bool(
        re.fullmatch(
            r"(what\s+(is|s)\s+my\s+email|whats\s+my\s+email|tell\s+me\s+my\s+email|my\s+email)",
            q_norm,
        )
    )
    if is_name_q or is_email_q:
        display_name = (user.name or "").strip() or user.email.split("@")[0]
        if is_email_q and not is_name_q:
            reply_text = f"You are signed in with **{user.email}**."
        elif "who am i" in q_norm:
            reply_text = f"You're **{display_name}** (signed in as **{user.email}**)."
        else:
            reply_text = f"Your name is **{display_name}**."

        assistant_msg = ChatMessage(
            session_id=session.id,
            role="assistant",
            content=reply_text,
            query_plan={"operation": "account_identity", "intent": "identity"},
            execution_result={
                "operation": "account_identity",
                "columns_used": [],
                "summary_metric": None,
                "metric_name": None,
                "data_points": [],
                "row_count_analyzed": 0,
                "is_empty": True,
                "execution_time_ms": 0.5,
                "formatted_insights": [],
            },
            status="success",
            provider_used="sightloom_account",
            model_used="deterministic",
            execution_time_ms=0.5,
        )
        db.add(assistant_msg)
        session.updated_at = func.now()
        db.commit()
        db.refresh(assistant_msg)
        db.refresh(session)
        return ConversationMessageResponse(
            conversation_id=session.id,
            conversation_title=session.title,
            user_message=clean_question,
            assistant_message=reply_text,
            query_plan={"operation": "account_identity", "intent": "identity"},
            execution_result=assistant_msg.execution_result,
            supporting_evidence=[],
            limitations=[],
            suggested_questions=[],
            timestamp=assistant_msg.created_at,
            intent="identity",
        )

    # 5. Fast cached dataset and schema loading (<1ms on cache hit)
    storage = get_storage_service()
    df, schema_info = get_cached_dataset_and_schema(dataset, storage)

    # 7. Conversational context (exclude current message echo, sanitized)
    recent_msgs = _build_sanitized_history(session, exclude_msg_id=user_msg.id)

    # 8. Query Planning
    plan = plan_user_query(clean_question, schema_info, recent_msgs, db=db)

    # 9. Query Validation
    is_valid, validation_err, resolved_plan = validate_query_plan(plan, df)

    # 10. Query Execution & Explanation
    limitations: List[str] = [
        "Analysis is descriptive and strictly bounded to the records provided in the dataset."
    ]

    if not is_valid:
        resolved_plan = plan
        execution_result = ExecutionResult(
            operation=plan.operation.value,
            columns_used=[],
            summary_metric=None,
            metric_name=None,
            data_points=[],
            row_count_analyzed=0,
            is_empty=True,
            execution_time_ms=0.0,
            formatted_insights=[]
        )
        explanation_content = validation_err or "I was unable to analyze this question with the available dataset columns."
        msg_status = "error"
    else:
        execution_result = execute_query_plan(df, resolved_plan)
        explanation_content = explain_execution_result(
            question=clean_question,
            plan=resolved_plan,
            result=execution_result,
            db=db,
            schema_info=schema_info,
            recent_messages=recent_msgs
        )
        if resolved_plan.operation == AnalyticalOperation.CLARIFICATION_NEEDED:
            msg_status = resolved_plan.intent.value if resolved_plan.intent else "clarification_needed"
        elif resolved_plan.operation == AnalyticalOperation.UNSUPPORTED:
            msg_status = "unsupported"
        else:
            msg_status = "success"

        if resolved_plan.operation == AnalyticalOperation.CORRELATION:
            limitations.append("Correlation reflects observational co-movement and does not prove causation.")
        elif resolved_plan.operation == AnalyticalOperation.OUTLIER_SUMMARY:
            limitations.append("Outliers are identified via the 1.5*IQR statistical rule; investigate underlying business context.")
        elif resolved_plan.operation in (AnalyticalOperation.TIME_AGGREGATION, AnalyticalOperation.TREND_SUMMARY):
            limitations.append("Trends describe observed historical movements and do not constitute forward forecasts.")

    # Contextual recommendation questions tailored to this dataset and filtered against asked history
    asked_questions = [
        m.content.strip()
        for m in session.messages
        if m.role == "user"
    ]
    if message_text.strip() not in asked_questions:
        asked_questions.append(message_text.strip())

    suggested_questions = generate_suggested_questions(
        schema_info,
        resolved_plan,
        asked_questions=asked_questions
    )
    plan_dict = resolved_plan.model_dump()
    plan_dict["suggested_questions"] = suggested_questions

    # 11. Log AI usage safely without hardcoded dummy token estimates
    try:
        is_det = msg_status in ("clarification", "clarification_needed", "greeting", "platform_help", "general_conversation", "unsupported", "error")
        usage_log = AIUsageLog(
            user_id=user.id,
            workspace_id=dataset.workspace_id,
            dataset_id=dataset.id,
            provider="deterministic_engine" if is_det else "provider_router",
            model="deterministic" if is_det else "router",
            fallback_used=(msg_status != "success"),
            status="success" if msg_status == "success" else "fallback",
            execution_time_ms=execution_result.execution_time_ms
        )
        db.add(usage_log)
    except Exception as log_err:
        logger.warning(f"Failed to record AIUsageLog: {log_err}")

    # 12. Save Assistant Message
    assistant_msg = ChatMessage(
        session_id=session.id,
        role="assistant",
        content=explanation_content,
        query_plan=plan_dict,
        execution_result=execution_result.model_dump(),
        status=msg_status,
        provider_used="multi_provider",
        model_used="router",
        execution_time_ms=execution_result.execution_time_ms
    )
    db.add(assistant_msg)

    # Auto-rename placeholder thread titles based on what is actually being asked
    current_title = (session.title or "").strip().lower()
    if current_title in _PLACEHOLDER_TITLES and resolved_plan.intent not in (
        UserIntent.GREETING,
    ):
        session.title = _generate_conversation_title(
            question=clean_question,
            plan=resolved_plan,
            execution_result=execution_result,
        )

    # Update session timestamp
    session.updated_at = func.now()
    db.commit()
    db.refresh(assistant_msg)
    db.refresh(session)

    supporting_evidence = list(execution_result.formatted_insights)
    if execution_result.summary_metric is not None and execution_result.metric_name:
        supporting_evidence.append(f"{execution_result.metric_name}: {execution_result.summary_metric}")

    return ConversationMessageResponse(
        conversation_id=session.id,
        conversation_title=session.title,
        user_message=clean_question,
        assistant_message=explanation_content,
        query_plan=plan_dict,
        execution_result=execution_result.model_dump(),
        supporting_evidence=supporting_evidence,
        limitations=limitations,
        suggested_questions=suggested_questions,
        timestamp=assistant_msg.created_at,
        intent=resolved_plan.intent.value if resolved_plan.intent else msg_status
    )

import logging
from typing import Any, Dict, List
from fastapi import APIRouter, Depends, status
from sqlalchemy.orm import Session

from app.api.auth import get_current_user
from app.api.deps import require_verified_email
from app.core.database import get_db
from app.core.rate_limit import RateLimitDependency, enforce_user_rate_limit
from app.models.user import User
from app.schemas.chat import (
    AskQuestionRequest,
    ChatMessageResponse,
    ChatSessionListItem,
    ChatSessionResponse,
    ConversationListItem,
    ConversationMessageResponse,
    ConversationResponse,
    CreateConversationRequest,
    CreateSessionRequest,
    SendMessageRequest,
    UpdateConversationRequest,
)
from app.services.chat_service import (
    ask_dataset_question,
    create_chat_session,
    delete_chat_session,
    get_chat_session,
    list_chat_sessions,
    rename_chat_session,
    send_conversation_message,
)

logger = logging.getLogger(__name__)

router = APIRouter(tags=["Ask Sightloom - Conversational Analytics"])


@router.post(
    "/datasets/{dataset_id}/chat/sessions",
    response_model=ChatSessionResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create a new Ask Sightloom chat session",
    dependencies=[Depends(RateLimitDependency(max_requests=30, window_seconds=60))]
)
def create_session_endpoint(
    dataset_id: int,
    request: CreateSessionRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Initializes a new conversational session for the verified dataset."""
    session = create_chat_session(
        db=db,
        user=current_user,
        dataset_id=dataset_id,
        title=request.title
    )
    return ChatSessionResponse.model_validate(session)


@router.get(
    "/datasets/{dataset_id}/chat/sessions",
    response_model=List[ChatSessionListItem],
    summary="List chat sessions for a dataset",
    dependencies=[Depends(RateLimitDependency(max_requests=60, window_seconds=60))]
)
def list_sessions_endpoint(
    dataset_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Retrieves all chat sessions for the dataset created by the authenticated user."""
    return list_chat_sessions(
        db=db,
        user=current_user,
        dataset_id=dataset_id
    )


@router.get(
    "/chat/sessions/{session_id}",
    response_model=ChatSessionResponse,
    summary="Get chat session details and message history",
    dependencies=[Depends(RateLimitDependency(max_requests=60, window_seconds=60))]
)
def get_session_endpoint(
    session_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Returns the full conversation message history for a specific chat session."""
    session = get_chat_session(
        db=db,
        user=current_user,
        session_id=session_id
    )
    return ChatSessionResponse.model_validate(session)


@router.delete(
    "/chat/sessions/{session_id}",
    status_code=status.HTTP_200_OK,
    summary="Delete a chat session",
    dependencies=[Depends(RateLimitDependency(max_requests=30, window_seconds=60))]
)
def delete_session_endpoint(
    session_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Permanently deletes a chat session and all associated messages."""
    delete_chat_session(
        db=db,
        user=current_user,
        session_id=session_id
    )
    return {"detail": "Chat session successfully deleted."}


@router.post(
    "/datasets/{dataset_id}/chat/ask",
    response_model=ChatMessageResponse,
    status_code=status.HTTP_200_OK,
    summary="Ask Sightloom a natural language question about a dataset",
    dependencies=[Depends(RateLimitDependency(max_requests=30, window_seconds=60))]
)
def ask_question_endpoint(
    dataset_id: int,
    request: AskQuestionRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    Submits a natural language query against a dataset.
    Generates a deterministic plan, executes calculations in Python/Pandas,
    and returns a factual explanation grounded exclusively in verified results.
    """
    require_verified_email(current_user)
    enforce_user_rate_limit("chat", 30, 60, user_id=current_user.id)
    return ask_dataset_question(
        db=db,
        user=current_user,
        dataset_id=dataset_id,
        request=request
    )


# =============================================================================
# Section 8 API Endpoints — /datasets/{dataset_id}/chat/conversations
# =============================================================================

@router.post(
    "/datasets/{dataset_id}/chat/conversations",
    response_model=ConversationResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create a new conversation for a dataset",
    dependencies=[Depends(RateLimitDependency(max_requests=30, window_seconds=60))]
)
def create_conversation_endpoint(
    dataset_id: int,
    request: CreateConversationRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Initializes a new persistent conversation scoped to the authenticated user and dataset."""
    session = create_chat_session(
        db=db,
        user=current_user,
        dataset_id=dataset_id,
        title=request.title
    )
    return ConversationResponse.model_validate(session)


@router.get(
    "/datasets/{dataset_id}/chat/conversations",
    response_model=List[ConversationListItem],
    summary="List all conversations for a dataset",
    dependencies=[Depends(RateLimitDependency(max_requests=60, window_seconds=60))]
)
def list_conversations_endpoint(
    dataset_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Retrieves all conversations for the dataset owned by the authenticated user."""
    return list_chat_sessions(
        db=db,
        user=current_user,
        dataset_id=dataset_id
    )


@router.get(
    "/datasets/{dataset_id}/chat/conversations/{conversation_id}",
    response_model=ConversationResponse,
    summary="Retrieve a conversation and its message history",
    dependencies=[Depends(RateLimitDependency(max_requests=60, window_seconds=60))]
)
def get_conversation_endpoint(
    dataset_id: int,
    conversation_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Returns the conversation details and full message history."""
    session = get_chat_session(
        db=db,
        user=current_user,
        session_id=conversation_id
    )
    # Ensure conversation matches target dataset
    if session.dataset_id != dataset_id:
        from fastapi import HTTPException
        raise HTTPException(status_code=404, detail="Conversation not found for this dataset.")
    return ConversationResponse.model_validate(session)


@router.post(
    "/datasets/{dataset_id}/chat/conversations/{conversation_id}/messages",
    response_model=ConversationMessageResponse,
    status_code=status.HTTP_200_OK,
    summary="Send a natural language question in a conversation",
    dependencies=[Depends(RateLimitDependency(max_requests=30, window_seconds=60))]
)
def send_conversation_message_endpoint(
    dataset_id: int,
    conversation_id: str,
    request: SendMessageRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    Submits a natural language query within an existing conversation.
    Executes deterministic calculations in Python/Pandas, produces verified numerical results,
    and returns conversational answers with supporting evidence and analytical limitations.
    """
    require_verified_email(current_user)
    enforce_user_rate_limit("chat", 30, 60, user_id=current_user.id)
    question_text = request.get_text()
    return send_conversation_message(
        db=db,
        user=current_user,
        dataset_id=dataset_id,
        conversation_id=conversation_id,
        message_text=question_text
    )


@router.patch(
    "/datasets/{dataset_id}/chat/conversations/{conversation_id}",
    response_model=ConversationResponse,
    status_code=status.HTTP_200_OK,
    summary="Rename a conversation",
    dependencies=[Depends(RateLimitDependency(max_requests=30, window_seconds=60))]
)
def rename_conversation_endpoint(
    dataset_id: int,
    conversation_id: str,
    request: UpdateConversationRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Updates the title of an existing conversation owned by the authenticated user."""
    session = rename_chat_session(
        db=db,
        user=current_user,
        dataset_id=dataset_id,
        session_id=conversation_id,
        title=request.title
    )
    return ConversationResponse.model_validate(session)


@router.delete(
    "/datasets/{dataset_id}/chat/conversations/{conversation_id}",
    status_code=status.HTTP_200_OK,
    summary="Delete a conversation",
    dependencies=[Depends(RateLimitDependency(max_requests=30, window_seconds=60))]
)
def delete_conversation_endpoint(
    dataset_id: int,
    conversation_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Permanently deletes a conversation and all its messages."""
    session = get_chat_session(
        db=db,
        user=current_user,
        session_id=conversation_id
    )
    if session.dataset_id != dataset_id:
        from fastapi import HTTPException
        raise HTTPException(status_code=404, detail="Conversation not found for this dataset.")
    delete_chat_session(
        db=db,
        user=current_user,
        session_id=conversation_id
    )
    return {"detail": "Conversation successfully deleted."}


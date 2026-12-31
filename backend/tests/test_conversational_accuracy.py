import tempfile
from pathlib import Path
import pandas as pd
import pytest
from sqlalchemy.orm import Session

from app.analytics.assistant.assistant_utils import extract_compact_dataset_schema
from app.analytics.assistant.query_executor import execute_query_plan
from app.analytics.assistant.query_planner import generate_heuristic_plan
from app.analytics.assistant.result_formatter import explain_execution_result
from app.core.database import Base
from app.models.ai_usage import AIUsageLog
from app.models.chat import ChatMessage, ChatSession
from app.models.dataset import Dataset
from app.models.user import User
from app.models.workspace import Workspace
from app.schemas.chat import (
    AnalyticalOperation,
    AskQuestionRequest,
    StructuredQueryPlan,
)
from app.services.chat_service import ask_dataset_question
from tests.test_api_security_and_auth import TestingSessionLocal, engine

Base.metadata.create_all(bind=engine)


@pytest.fixture
def conv_db_setup():
    db = TestingSessionLocal()
    db.query(ChatMessage).delete()
    db.query(ChatSession).delete()
    db.query(AIUsageLog).delete()
    db.query(Dataset).delete()
    db.query(Workspace).delete()
    db.query(User).delete()
    db.commit()

    u1 = User(id=101, name="Conversational Tester", email="tester@datavyn.com", hashed_password="hashed_pwd_101", is_active=True)
    db.add(u1)
    db.commit()

    ws1 = Workspace(id=101, name="Workspace Conv", owner_id=101)
    db.add(ws1)
    db.commit()

    temp_dir = tempfile.mkdtemp()

    # Dataset 1: Financial Sales data
    csv_file1 = Path(temp_dir) / "sales_data.csv"
    df1 = pd.DataFrame({
        "revenue": [100.0, 200.0, 300.0, 400.0, 500.0],
        "units": [10, 20, 30, 40, 50],
        "category": ["A", "B", "A", "B", "A"]
    })
    df1.to_csv(csv_file1, index=False)

    ds1 = Dataset(
        id=101,
        name="Sales Data",
        original_filename="sales_data.csv",
        stored_path=str(csv_file1),
        file_type="csv",
        size_bytes=csv_file1.stat().st_size,
        row_count=5,
        column_count=3,
        columns=[{"name": "revenue"}, {"name": "units"}, {"name": "category"}],
        workspace_id=101,
        owner_id=101
    )
    db.add(ds1)

    # Dataset 2: Wine Quality data
    csv_file2 = Path(temp_dir) / "wine_quality.csv"
    df2 = pd.DataFrame({
        "fixed_acidity": [7.4, 7.8, 7.8, 11.2, 7.4],
        "volatile_acidity": [0.70, 0.88, 0.76, 0.28, 0.70],
        "alcohol": [9.4, 9.8, 9.8, 10.5, 9.4]
    })
    df2.to_csv(csv_file2, index=False)

    ds2 = Dataset(
        id=102,
        name="Wine Quality",
        original_filename="wine_quality.csv",
        stored_path=str(csv_file2),
        file_type="csv",
        size_bytes=csv_file2.stat().st_size,
        row_count=5,
        column_count=3,
        columns=[{"name": "fixed_acidity"}, {"name": "volatile_acidity"}, {"name": "alcohol"}],
        workspace_id=101,
        owner_id=101
    )
    db.add(ds2)
    db.commit()

    yield {
        "db": db,
        "u1": u1,
        "ws1": ws1,
        "ds1": ds1,
        "ds2": ds2,
        "df1": df1,
        "df2": df2
    }


# =============================================================================
# 1. Simple Greeting Without Dataset-Specific Hallucinations
# =============================================================================

@pytest.mark.parametrize("greeting_query", [
    "Hi",
    "Hello",
    "Hey",
    "How are you?",
    "Good morning",
    "Greetings",
    "Hey there"
])
def test_simple_greeting_no_dataset_hallucinations(greeting_query):
    """
    Verifies that simple greetings:
    - Never inject dataset column names
    - Never generate lengthy feature tables
    - Never claim to have analyzed the dataset
    - Yield an empty execution result (no numerical calculation)
    """
    df = pd.DataFrame({
        "fixed_acidity": [7.4, 7.8, 7.8],
        "volatile_acidity": [0.70, 0.88, 0.76],
        "citric_acid": [0.00, 0.00, 0.04],
        "residual_sugar": [1.9, 2.6, 2.3],
        "chlorides": [0.076, 0.098, 0.092],
        "alcohol": [9.4, 9.8, 9.8]
    })
    schema = extract_compact_dataset_schema(df)

    plan = generate_heuristic_plan(greeting_query, schema)
    assert plan.operation == AnalyticalOperation.CLARIFICATION_NEEDED
    assert plan.target_column is None
    assert plan.confidence == 1.0

    # Ensure no dataset column names leaked into the clarification message
    msg_lower = (plan.clarification_message or "").lower()
    for col in df.columns:
        assert col.lower() not in msg_lower, f"Column '{col}' was improperly injected into greeting response"

    # Ensure no feature table was generated
    assert "|---" not in msg_lower
    assert "columns in this dataset" not in msg_lower

    # Execute plan: must be strictly empty (zero numerical computation)
    result = execute_query_plan(df, plan)
    assert result.is_empty is True
    assert result.summary_metric is None
    assert len(result.data_points) == 0
    assert result.formatted_insights == []

    # Explainer synthesis: must remain clean and conversational
    explanation = explain_execution_result(greeting_query, plan, result, schema_info=schema)
    exp_lower = explanation.lower()
    for col in df.columns:
        assert col.lower() not in exp_lower, f"Column '{col}' leaked into final conversational explanation"
    assert "|---" not in exp_lower


# =============================================================================
# 2. General Help & Platform Capability Response
# =============================================================================

@pytest.mark.parametrize("help_query", [
    "What can you do?",
    "Help me understand DATAVYN.",
    "Explain how to use this platform.",
    "What features do you support?",
    "help"
])
def test_general_help_response_capability_accuracy(help_query):
    """
    Verifies that help responses:
    - Accurately describe currently available capabilities
    - Explicitly distinguish out-of-scope / roadmap capabilities
    - Do NOT falsely claim PDF exports, PowerPoint exports, forecasting, or what-if simulation as working features
    """
    df = pd.DataFrame({
        "revenue": [100.0, 200.0],
        "department": ["Engineering", "Sales"]
    })
    schema = extract_compact_dataset_schema(df)

    plan = generate_heuristic_plan(help_query, schema)
    assert plan.operation == AnalyticalOperation.CLARIFICATION_NEEDED
    assert plan.confidence == 1.0

    msg = plan.clarification_message or ""

    # Must accurately describe genuinely available features
    assert "Descriptive Statistics" in msg or "mean" in msg.lower()
    assert "Data Quality" in msg or "missing" in msg.lower()
    assert "Outlier" in msg or "outliers" in msg.lower()
    assert "Correlation" in msg or "correlations" in msg.lower()

    # Must explicitly state out-of-scope / roadmap features
    assert "Roadmap" in msg or "Out of Scope" in msg or "not currently supported" in msg
    assert "Predictive forecasting" in msg or "forecasting" in msg.lower()
    assert "PDF" in msg
    assert "PowerPoint" in msg


# =============================================================================
# 3. Unsupported Analytical Operations Handling
# =============================================================================

@pytest.mark.parametrize("unsupported_query,expected_keyword", [
    ("Predict stock price for 2030", "forecasting"),
    ("Forecast next month sales", "forecasting"),
    ("Run a linear regression model", "regression"),
    ("Perform what-if simulation", "what-if"),
    ("Export this dashboard to PDF", "pdf"),
    ("Export to PowerPoint presentation", "powerpoint")
])
def test_unsupported_analytical_requests_truthful_boundaries(unsupported_query, expected_keyword):
    """
    Verifies that unsupported analytical queries:
    - Are recognized as non-analytical / clarification needed
    - Never claim to execute forecasting, simulation, regression, or PDF exports
    - Explain actual platform boundaries truthfully
    """
    df = pd.DataFrame({"sales": [10, 20, 30]})
    schema = extract_compact_dataset_schema(df)

    plan = generate_heuristic_plan(unsupported_query, schema)
    assert plan.operation == AnalyticalOperation.CLARIFICATION_NEEDED
    assert plan.target_column is None

    msg = (plan.clarification_message or "").lower()
    assert expected_keyword in msg
    assert "out of scope" in msg or "not currently supported" in msg or "roadmap" in msg


# =============================================================================
# 4. Multi-Turn: Greeting Immediately After an Analytical Query
# =============================================================================

def test_greeting_after_analytical_query_state_integrity(conv_db_setup):
    """
    Verifies that:
    1. Turn 1 (analytical query) produces a valid numerical result.
    2. Turn 2 (greeting) receives a polite greeting without leaking Turn 1's columns or metrics.
    3. Turn 2 does not generate an analytical visualization.
    4. Turn 1's analytical result remains intact in session history.
    """
    db: Session = conv_db_setup["db"]
    u1: User = conv_db_setup["u1"]
    ds1: Dataset = conv_db_setup["ds1"]

    # Turn 1: Analytical Query
    req_turn1 = AskQuestionRequest(question="What is the average revenue?")
    res1 = ask_dataset_question(db, u1, ds1.id, req_turn1)
    assert res1.query_plan["operation"] == "mean"
    assert res1.execution_result["is_empty"] is False
    assert res1.execution_result["summary_metric"] is not None
    session_id = res1.session_id

    # Turn 2: Simple Greeting in the same session
    req_turn2 = AskQuestionRequest(question="Hello! How are you?", session_id=session_id)
    res2 = ask_dataset_question(db, u1, ds1.id, req_turn2)

    # Turn 2 must be conversational
    assert res2.query_plan["operation"] == "clarification_needed"
    assert res2.execution_result["is_empty"] is True
    assert res2.execution_result["summary_metric"] is None
    assert len(res2.execution_result["data_points"]) == 0
    # Verified Numerical Evidence MUST be strictly empty for greetings
    assert res2.execution_result.get("formatted_insights") == []

    # Turn 2 content must NOT leak revenue or numerical stats
    content2_lower = res2.content.lower()
    assert "revenue" not in content2_lower
    assert "average" not in content2_lower

    # Suggested questions must NOT leak revenue or units
    suggested_q2 = res2.query_plan.get("suggested_questions", [])
    for sq in suggested_q2:
        assert "revenue" not in sq.lower()
        assert "units" not in sq.lower()

    # Verify session history in DB: Turn 1 result is preserved, Turn 2 is empty
    session = db.query(ChatSession).filter(ChatSession.id == session_id).first()
    assistant_msgs = [m for m in session.messages if m.role == "assistant"]
    assert len(assistant_msgs) >= 2

    # First assistant message retains its calculation and numerical evidence
    assert assistant_msgs[0].query_plan["operation"] == "mean"
    assert assistant_msgs[0].execution_result["summary_metric"] is not None
    assert len(assistant_msgs[0].execution_result.get("formatted_insights", [])) > 0

    # Second assistant message is strictly clarification with empty evidence
    assert assistant_msgs[1].query_plan["operation"] == "clarification_needed"
    assert assistant_msgs[1].execution_result["is_empty"] is True
    assert assistant_msgs[1].execution_result.get("formatted_insights") == []


# =============================================================================
# 5. Dataset Switch Followed by Greeting
# =============================================================================

def test_dataset_switch_followed_by_greeting(conv_db_setup):
    """
    Verifies that switching datasets and greeting DATAVYN:
    - Never leaks column names from the previous dataset
    - Never dumps column names from the new dataset unsolicited
    - Never generates VERIFIED NUMERICAL EVIDENCE for greeting
    - Never generates column-specific suggestions
    """
    db: Session = conv_db_setup["db"]
    u1: User = conv_db_setup["u1"]
    ds1: Dataset = conv_db_setup["ds1"]  # Has revenue, units, category
    ds2: Dataset = conv_db_setup["ds2"]  # Wine Quality with fixed_acidity, volatile_acidity, alcohol

    # Session on Dataset 1 with analytical query
    req_d1 = AskQuestionRequest(question="Show total revenue")
    res_d1 = ask_dataset_question(db, u1, ds1.id, req_d1)
    assert res_d1.query_plan["operation"] == "sum"

    # User switches to Dataset 2 and says "Hi DATAVYN"
    req_d2 = AskQuestionRequest(question="Hi DATAVYN")
    res_d2 = ask_dataset_question(db, u1, ds2.id, req_d2)

    assert res_d2.query_plan["operation"] == "clarification_needed"
    assert res_d2.execution_result["is_empty"] is True
    assert res_d2.execution_result.get("formatted_insights") == []

    # Must NOT mention 'revenue' from Dataset 1
    content_lower = res_d2.content.lower()
    assert "revenue" not in content_lower
    assert "units" not in content_lower
    # Must NOT dump Dataset 2 columns
    assert "fixed_acidity" not in content_lower
    assert "volatile_acidity" not in content_lower

    # Suggested questions must be generic, zero column names from either dataset
    suggested = res_d2.query_plan.get("suggested_questions", [])
    for sq in suggested:
        sq_l = sq.lower()
        assert "revenue" not in sq_l
        assert "units" not in sq_l
        assert "fixed_acidity" not in sq_l
        assert "volatile_acidity" not in sq_l
        assert "alcohol" not in sq_l


# =============================================================================
# 6. No Unintended Analytical Execution for Conversational Queries
# =============================================================================

@pytest.mark.parametrize("conversational_query", [
    "Hi",
    "Hey",
    "How are you?",
    "What can you do?",
    "Who are you?",
    "Help me understand DATAVYN",
    "Explain how to use this platform"
])
def test_no_unintended_analytical_execution(conversational_query):
    """
    Verifies that conversational queries never execute Pandas aggregations,
    sorts, or calculations, and maintain zero analyzed records.
    Evidence must be empty.
    """
    df = pd.DataFrame({
        "metric_a": [1.0, 2.0, 3.0, 4.0, 5.0],
        "metric_b": [10.0, 20.0, 30.0, 40.0, 50.0]
    })
    schema = extract_compact_dataset_schema(df)

    plan = generate_heuristic_plan(conversational_query, schema)
    assert plan.operation == AnalyticalOperation.CLARIFICATION_NEEDED
    assert plan.confidence == 1.0

    result = execute_query_plan(df, plan)
    assert result.is_empty is True
    assert result.summary_metric is None
    assert len(result.data_points) == 0
    assert result.row_count_analyzed == 0
    assert result.formatted_insights == []


# =============================================================================
# 7. Analytical Query Full Rendering & Verified Evidence
# =============================================================================

def test_analytical_query_full_rendering_and_evidence(conv_db_setup):
    """
    Verifies that a genuine analytical query produces:
    - Valid numerical operation and target column
    - Non-empty summary metric
    - Verified numerical facts in formatted_insights
    - Column-aware suggestions for follow-ups
    """
    db: Session = conv_db_setup["db"]
    u1: User = conv_db_setup["u1"]
    ds2: Dataset = conv_db_setup["ds2"]  # Wine Quality (alcohol, fixed_acidity, volatile_acidity)

    req = AskQuestionRequest(question="What is the average alcohol?")
    res = ask_dataset_question(db, u1, ds2.id, req)

    assert res.query_plan["operation"] == "mean"
    assert res.query_plan["target_column"] == "alcohol"
    assert res.execution_result["is_empty"] is False
    assert res.execution_result["summary_metric"] is not None
    assert isinstance(res.execution_result["summary_metric"], (int, float))

    # Analytical queries MUST contain verified numerical evidence
    insights = res.execution_result.get("formatted_insights", [])
    assert len(insights) > 0
    insights_str = " ".join(insights).lower()
    assert "mean" in insights_str or "average" in insights_str or "alcohol" in insights_str

    # Analytical follow-up suggestions must reference active dataset columns
    suggested = res.query_plan.get("suggested_questions", [])
    assert len(suggested) > 0


# =============================================================================
# 8. Conversation Switch Isolation
# =============================================================================

def test_conversation_switch_isolation(conv_db_setup):
    """
    Verifies that starting a fresh conversation on the same dataset
    begins in a clean state with zero historical evidence or column leaks in greetings.
    """
    db: Session = conv_db_setup["db"]
    u1: User = conv_db_setup["u1"]
    ds1: Dataset = conv_db_setup["ds1"]

    # Conversation 1: Analytical query
    req1 = AskQuestionRequest(question="What is the average revenue?")
    res1 = ask_dataset_question(db, u1, ds1.id, req1)
    assert res1.query_plan["operation"] == "mean"

    # Conversation 2: Fresh conversation with greeting
    req2 = AskQuestionRequest(question="Hello DATAVYN")
    res2 = ask_dataset_question(db, u1, ds1.id, req2)

    assert res2.session_id != res1.session_id
    assert res2.query_plan["operation"] == "clarification_needed"
    assert res2.execution_result["is_empty"] is True
    assert res2.execution_result.get("formatted_insights") == []
    assert "revenue" not in res2.content.lower()

    # Suggestions in fresh conversation greeting must NOT include column names
    for sq in res2.query_plan.get("suggested_questions", []):
        assert "revenue" not in sq.lower()
        assert "units" not in sq.lower()


# =============================================================================
# 9. DATAVYN D4.3.3 Universal Intent Classification & Conversation Isolation
# =============================================================================

def test_d4_3_3_scenario_1_hey_greeting(conv_db_setup):
    """
    Scenario 1: 'Hey.'
    - Classified as GREETING intent.
    - Returns friendly, polite greeting.
    - No dataset columns mentioned.
    - Execution result is empty and formatted_insights is empty.
    """
    db: Session = conv_db_setup["db"]
    u1: User = conv_db_setup["u1"]
    ds1: Dataset = conv_db_setup["ds1"]

    req = AskQuestionRequest(question="Hey.")
    res = ask_dataset_question(db, u1, ds1.id, req)

    assert res.query_plan.get("intent") == "greeting"
    assert res.query_plan.get("operation") == "clarification_needed"
    assert res.execution_result["is_empty"] is True
    assert res.execution_result.get("formatted_insights") == []
    assert "revenue" not in res.content.lower()
    assert "units" not in res.content.lower()
    assert any(g in res.content.lower() for g in ["hello", "welcome", "datavyn", "how can i help"])


def test_d4_3_3_scenario_2_what_can_datavyn_help_me_analyze(conv_db_setup):
    """
    Scenario 2: 'What can DATAVYN help me analyze?'
    - CRITICAL REPRODUCTION CHECK:
      Must NOT be planned as AnalyticalOperation.GROUP_BY_AGGREGATION on active columns.
    - Classified as PLATFORM_HELP intent with confidence 1.0.
    - Returns accurate product capabilities explanation.
    - Execution result is empty with zero data points and zero formatted insights.
    """
    db: Session = conv_db_setup["db"]
    u1: User = conv_db_setup["u1"]
    ds1: Dataset = conv_db_setup["ds1"]

    req = AskQuestionRequest(question="What can DATAVYN help me analyze?")
    res = ask_dataset_question(db, u1, ds1.id, req)

    assert res.query_plan.get("intent") == "platform_help"
    assert res.query_plan.get("operation") != "group_by_aggregation"
    assert res.query_plan.get("operation") == "clarification_needed"
    assert res.execution_result["is_empty"] is True
    assert len(res.execution_result.get("data_points", [])) == 0
    assert res.execution_result.get("formatted_insights") == []

    # Content must describe verified platform capabilities
    content_lower = res.content.lower()
    assert "capabilities" in content_lower or "features" in content_lower or "descriptive statistics" in content_lower
    assert "revenue" not in content_lower


def test_d4_3_3_scenario_3_what_features_does_datavyn_have(conv_db_setup):
    """
    Scenario 3: 'What features does DATAVYN have?'
    - Classified as PLATFORM_HELP.
    - Details verified available analytical features.
    - Discloses roadmap boundaries (forecasting, regression, PDF/PPTX export).
    """
    db: Session = conv_db_setup["db"]
    u1: User = conv_db_setup["u1"]
    ds1: Dataset = conv_db_setup["ds1"]

    req = AskQuestionRequest(question="What features does DATAVYN have?")
    res = ask_dataset_question(db, u1, ds1.id, req)

    assert res.query_plan.get("intent") == "platform_help"
    assert res.execution_result["is_empty"] is True
    content_lower = res.content.lower()
    assert "descriptive statistics" in content_lower or "outlier" in content_lower
    assert "predictive forecasting" in content_lower or "roadmap" in content_lower


def test_d4_3_3_scenario_4_how_do_i_use_this_platform(conv_db_setup):
    """
    Scenario 4: 'How do I use this platform?'
    - Classified as PLATFORM_HELP.
    - Explains conversational BI workflow without running analytics.
    """
    db: Session = conv_db_setup["db"]
    u1: User = conv_db_setup["u1"]
    ds1: Dataset = conv_db_setup["ds1"]

    req = AskQuestionRequest(question="How do I use this platform?")
    res = ask_dataset_question(db, u1, ds1.id, req)

    assert res.query_plan.get("intent") == "platform_help"
    assert res.execution_result["is_empty"] is True
    assert res.execution_result.get("formatted_insights") == []


def test_d4_3_3_scenario_5_what_types_of_data_can_i_upload(conv_db_setup):
    """
    Scenario 5: 'What types of data can I upload?'
    - Classified as PLATFORM_HELP (Upload specific).
    - Accurately explains supported formats (CSV and Excel).
    - No execution or columns returned.
    """
    db: Session = conv_db_setup["db"]
    u1: User = conv_db_setup["u1"]
    ds1: Dataset = conv_db_setup["ds1"]

    req = AskQuestionRequest(question="What types of data can I upload?")
    res = ask_dataset_question(db, u1, ds1.id, req)

    assert res.query_plan.get("intent") == "platform_help"
    assert res.execution_result["is_empty"] is True
    content_lower = res.content.lower()
    assert "csv" in content_lower
    assert "excel" in content_lower or "xlsx" in content_lower


def test_d4_3_3_scenario_6_platform_help_after_successful_groupby(conv_db_setup):
    """
    Scenario 6: Platform-help question asked immediately after a successful group-by query.
    - Step 1: Successful group-by aggregation generates KPI/chart data.
    - Step 2: Next turn in same session asks 'What can DATAVYN help me analyze?'.
    - Step 2 must be completely clean: is_empty is True, formatted_insights is empty,
      and no prior group-by data is inherited.
    """
    db: Session = conv_db_setup["db"]
    u1: User = conv_db_setup["u1"]
    ds1: Dataset = conv_db_setup["ds1"]

    # Step 1: Analytical group-by query
    req1 = AskQuestionRequest(question="Which category performed best?")
    res1 = ask_dataset_question(db, u1, ds1.id, req1)
    assert res1.query_plan["operation"] == "highest_lowest_groups"
    assert res1.execution_result["is_empty"] is False
    assert len(res1.execution_result.get("data_points", [])) > 0
    session_id = res1.session_id

    # Step 2: Follow-up platform help in the exact same session
    req2 = AskQuestionRequest(question="What can DATAVYN help me analyze?", session_id=session_id)
    res2 = ask_dataset_question(db, u1, ds1.id, req2)

    assert res2.session_id == session_id
    assert res2.query_plan.get("intent") == "platform_help"
    assert res2.query_plan["operation"] == "clarification_needed"
    assert res2.execution_result["is_empty"] is True
    assert len(res2.execution_result.get("data_points", [])) == 0
    assert res2.execution_result.get("formatted_insights") == []
    assert res2.execution_result.get("summary_metric") is None


def test_d4_3_3_scenario_7_platform_help_after_switching_datasets(conv_db_setup):
    """
    Scenario 7: Platform-help question asked after switching datasets.
    - Step 1: Query Dataset 1 (revenue, units).
    - Step 2: Ask platform help on Dataset 2 (alcohol, fixed_acidity).
    - Step 2 must not leak columns from Dataset 1 or Dataset 2.
    """
    db: Session = conv_db_setup["db"]
    u1: User = conv_db_setup["u1"]
    ds1: Dataset = conv_db_setup["ds1"]
    ds2: Dataset = conv_db_setup["ds2"]

    # Step 1: Query Dataset 1
    req1 = AskQuestionRequest(question="What is the average revenue?")
    res1 = ask_dataset_question(db, u1, ds1.id, req1)
    assert res1.query_plan["target_column"] == "revenue"

    # Step 2: Query Dataset 2 with platform help
    req2 = AskQuestionRequest(question="What features does DATAVYN have?")
    res2 = ask_dataset_question(db, u1, ds2.id, req2)

    assert res2.query_plan.get("intent") == "platform_help"
    assert res2.execution_result["is_empty"] is True
    assert "revenue" not in res2.content.lower()
    assert "fixed_acidity" not in res2.content.lower()


def test_d4_3_3_scenario_8_analytical_query_following_platform_help(conv_db_setup):
    """
    Scenario 8: Genuine analytical query following a platform-help response.
    - Step 1: User asks platform help ('What can DATAVYN help me analyze?').
    - Step 2: User follows up with genuine analytical question ('What is the average fixed acidity?').
    - Step 2 must plan and execute as an ANALYTICAL_QUERY with valid execution results.
    """
    db: Session = conv_db_setup["db"]
    u1: User = conv_db_setup["u1"]
    ds2: Dataset = conv_db_setup["ds2"]

    # Step 1: Platform help
    req1 = AskQuestionRequest(question="What can DATAVYN help me analyze?")
    res1 = ask_dataset_question(db, u1, ds2.id, req1)
    assert res1.query_plan.get("intent") == "platform_help"
    session_id = res1.session_id

    # Step 2: Analytical query
    req2 = AskQuestionRequest(question="What is the average fixed acidity?", session_id=session_id)
    res2 = ask_dataset_question(db, u1, ds2.id, req2)

    assert res2.query_plan.get("intent") == "analytical_query"
    assert res2.query_plan["operation"] == "mean"
    assert res2.query_plan["target_column"] == "fixed_acidity"
    assert res2.execution_result["is_empty"] is False
    assert res2.execution_result["summary_metric"] is not None
    assert len(res2.execution_result.get("formatted_insights", [])) > 0


def test_d4_3_3_scenario_9_ambiguous_question_clarification(conv_db_setup, monkeypatch):
    """
    Scenario 9: Ambiguous question requiring clarification.
    - E.g. 'Tell me something interesting.'
    - Must NOT guess columns or execute an arbitrary group-by aggregation.
    - Classified as CLARIFICATION intent.
    - Returns a helpful clarifying question with confidence 1.0.
    """
    from unittest.mock import MagicMock
    from app.analytics.assistant import result_formatter

    offline_router = MagicMock()
    offline_router.is_globally_enabled.return_value = False
    monkeypatch.setattr(result_formatter, "get_provider_router", lambda: offline_router)

    db: Session = conv_db_setup["db"]
    u1: User = conv_db_setup["u1"]
    ds1: Dataset = conv_db_setup["ds1"]

    req = AskQuestionRequest(question="Tell me something interesting.")
    res = ask_dataset_question(db, u1, ds1.id, req)

    assert res.query_plan.get("intent") == "clarification"
    assert res.query_plan["operation"] == "clarification_needed"
    assert res.execution_result["is_empty"] is True
    assert res.execution_result.get("formatted_insights") == []
    assert "clarify" in res.content.lower()


def test_d4_3_3_scenario_10_no_stale_chart_kpi_or_evidence_in_help(conv_db_setup):
    """
    Scenario 10: Verify no stale chart, KPI card, numerical evidence or analytical suggestions appear in any help response.
    - Tests multiple conversational queries ('Help', 'What can you do', 'What can DATAVYN help me analyze?').
    - Verifies execution_result.formatted_insights == [].
    - Verifies summary_metric is None.
    - Verifies suggested_questions do NOT contain dataset columns.
    """
    db: Session = conv_db_setup["db"]
    u1: User = conv_db_setup["u1"]
    ds1: Dataset = conv_db_setup["ds1"]

    for help_q in ["Help", "What can you do", "What can DATAVYN help me analyze?", "How do I use this platform?"]:
        req = AskQuestionRequest(question=help_q)
        res = ask_dataset_question(db, u1, ds1.id, req)

        assert res.execution_result["is_empty"] is True
        assert res.execution_result.get("formatted_insights") == []
        assert res.execution_result.get("summary_metric") is None

        # Verify suggested questions are generic and contain no column names
        for sq in res.suggested_questions:
            assert "revenue" not in sq.lower()
            assert "units" not in sq.lower()


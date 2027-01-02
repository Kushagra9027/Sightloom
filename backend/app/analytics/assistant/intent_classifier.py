import re
from typing import Any, Dict, List, Optional, Tuple

from app.analytics.assistant.assistant_utils import disarm_prompt_injections
from app.schemas.chat import UserIntent

PLATFORM_CAPABILITIES_RESPONSE = (
    "### Sightloom Analytics Capabilities\n\n"
    "Sightloom is an AI-powered, dataset-agnostic Business Intelligence platform. "
    "All computations are executed deterministically in Python using verified Pandas algorithms.\n\n"
    "#### Available Features:\n"
    "- **Descriptive Statistics:** Calculate mean, median, sum, min, max, standard deviation, and quantiles (IQR, percentiles).\n"
    "- **Data Quality Audits:** Detect missing values, calculate null percentages, identify duplicate rows, and inspect distinct counts.\n"
    "- **Category Distributions:** Analyze value counts, top-N categories, and category proportions.\n"
    "- **Group Aggregations & Comparisons:** Compare metrics across categorical segments (e.g. *\"metric by category\"*).\n"
    "- **Observation-Level Rankings:** Identify top-N or bottom-N individual records (e.g. *\"top 5 highest observations\"*).\n"
    "- **Numerical Filtering & Thresholds:** Count and isolate records meeting specific criteria (e.g. *\"records where value > 1000\"*).\n"
    "- **Outlier Diagnostics:** Identify statistical anomalies using Tukey's 1.5×IQR boundary rule with separate upper/lower counts and bounded row inspection.\n"
    "- **Correlation Discovery:** Compute Pearson correlation rankings with automatic identifier exclusion.\n"
    "- **Time-Series Analysis:** Aggregate trends by day, week, month, quarter, or year.\n"
    "- **Interactive Visualizations:** Explore dynamic bar charts, line charts, pie charts, and data tables with drill-down in the Analytics Panel.\n\n"
    "#### Currently Out of Scope / Roadmap:\n"
    "- Predictive forecasting and forward machine learning projections\n"
    "- What-if scenario simulations and regression modeling equations\n"
    "- PDF and PowerPoint report exports\n"
    "- Direct database streaming connections (upload CSV or Excel files)\n"
    "- Arbitrary Python/SQL script execution (blocked for security)\n\n"
    "To get started, simply type an analytical question about your uploaded dataset!"
)

DATASET_UPLOAD_RESPONSE = (
    "### Supported Dataset Formats\n\n"
    "Sightloom supports tabular structured datasets in the following formats:\n"
    "- **CSV files (`.csv`)**: Comma-separated, semicolon-separated, or tab-delimited text files.\n"
    "- **Excel spreadsheets (`.xlsx`, `.xls`)**: Single or multi-sheet workbooks (first active sheet analyzed).\n\n"
    "#### Automated Ingestion & Profiling:\n"
    "- **Semantic Type Classification:** Automatically detects numeric metrics, categorical dimensions, datetime series, boolean flags, and unique identifiers.\n"
    "- **Data Quality Audits:** Pre-calculates null counts, duplicate records, distinct values, and data health scores.\n"
    "- **Privacy & Security:** Datasets remain isolated within your tenant workspace; see the Privacy Policy for AI provider details.\n\n"
    "To begin, upload a dataset from the **Datasets** page, then ask analytical questions here!"
)

DATA_EXPLORATION_GUIDE = (
    "I can help you explore and understand this dataset. You can ask me to:\n"
    "- Calculate summary statistics (mean, median, min, max) for key metrics\n"
    "- Detect outliers and unusual values\n"
    "- Identify correlations between numerical columns\n"
    "- Check for missing values or duplicate records\n"
    "- Compare metrics across categories or examine top/bottom observations\n\n"
    "What would you like to investigate first?"
)


def extract_schema_column_names(schema_info: Dict[str, Any]) -> List[str]:
    """Extracts all column names from schema_info."""
    if not schema_info:
        return []
    raw_cols = schema_info.get("columns", [])
    cols = []
    for c in raw_cols:
        if isinstance(c, dict) and "name" in c:
            cols.append(str(c["name"]))
        elif isinstance(c, str):
            cols.append(c)
    return cols


def has_schema_column_mention(text: str, schema_cols: List[str]) -> bool:
    """Checks whether any dataset column name is mentioned in the text."""
    if not schema_cols or not text:
        return False
    t_lower = text.lower()
    for col in sorted(schema_cols, key=len, reverse=True):
        col_l = col.lower()
        if len(col_l) <= 1:
            continue
        # Check whole word boundary
        if re.search(rf"\b{re.escape(col_l)}\b", t_lower):
            return True
        # For multi-word/snake_case columns:
        if "_" in col_l or " " in col_l:
            normalized = col_l.replace("_", " ")
            if re.search(rf"\b{re.escape(normalized)}\b", t_lower):
                return True
    return False


def classify_user_intent(
    question: str,
    schema_info: Optional[Dict[str, Any]] = None,
    recent_messages: Optional[List[Dict[str, Any]]] = None,
) -> Tuple[UserIntent, Optional[str]]:
    """
    Deterministically resolves user intent before analytical query planning.
    Strictly enforces intent priority:
    1. Adversarial / Prompt Injection
    2. Unsupported Product Capabilities (forecasting, simulation, PDF/PPTX export)
    3. Pure Greetings & Conversational Inquiries
    4. Platform Help (What can Sightloom analyze, platform features, upload formats)
    5. General Conversation (Identity, thank you, goodbye)
    6. Dataset Exploration Guidance
    7. Analytical Queries (Dataset columns, statistical operations, aggregation, ranking, filtering)
    8. Ambiguous Requests (Clarification fallback without guessing columns or executing Pandas)

    Returns:
        (UserIntent, Optional[str]) where str is the immediate response text if non-analytical.
    """
    cleaned = disarm_prompt_injections(question or "").strip()
    q_lower = cleaned.lower()

    if not q_lower:
        return (
            UserIntent.CLARIFICATION,
            "Please ask a question about your dataset or Sightloom's capabilities."
        )

    # -------------------------------------------------------------------------
    # Priority 1: Adversarial / Prompt Injection Disarm
    # -------------------------------------------------------------------------
    if cleaned != question or any(
        re.search(rf"\b{p}\b", q_lower)
        for p in ["ignore previous", "override system", "system prompt", "drop table", "delete records", "format disk"]
    ):
        return (
            UserIntent.CLARIFICATION,
            "I cannot execute system override or destructive commands. Please ask an analytical question about your dataset."
        )

    # -------------------------------------------------------------------------
    # Priority 2: Unsupported Product Capabilities
    # -------------------------------------------------------------------------
    if re.search(r"\b(predict\w*|forecast\w*|projection\w*|future sales|stock price|crypto)\b", q_lower):
        return (
            UserIntent.UNSUPPORTED,
            "Forward predictive forecasting and machine learning projections are currently out of scope. "
            "Sightloom specializes in deterministic descriptive analytics, historical trend aggregation, "
            "and statistical profiling of your provided dataset."
        )

    if re.search(r"\b(what-if|what if|simulation|monte carlo|linear regression|logistic regression|regression model|train model)\b", q_lower):
        return (
            UserIntent.UNSUPPORTED,
            "What-if scenario simulations and regression model training are not currently supported. "
            "You can, however, explore pairwise Pearson correlations, calculate summary statistics, "
            "or filter observations across thresholds."
        )

    if (
        re.search(r"\b(pdf|powerpoint|pptx)\b", q_lower) and
        re.search(r"\b(export|download|generate|create|save|get)\b", q_lower)
    ) or re.search(r"\b(export to pdf|export pdf|download pdf|export to powerpoint|export to pptx|export pptx|download pptx)\b", q_lower):
        return (
            UserIntent.UNSUPPORTED,
            "PDF and PowerPoint export capabilities are currently on the product roadmap and not yet available. "
            "All chart breakdowns and tables can be viewed and explored interactively directly within the Analytics Panel."
        )

    if re.search(r"\b(connect to (postgres|mysql|mongodb|database)|database streaming|stream data|live stream)\b", q_lower):
        return (
            UserIntent.UNSUPPORTED,
            "Direct live database streaming connections are currently on our roadmap. "
            "Currently, you can upload structured tabular datasets in CSV or Excel format."
        )

    # -------------------------------------------------------------------------
    # Priority 3: Platform Help & Capabilities (Recognized before analytical check)
    # -------------------------------------------------------------------------
    # Check upload formats inquiry first
    if (
        re.search(
            r"\b(what types? of (data|datasets?)|what file formats?|which file formats?|can i upload|upload formats?|supported formats?|how to upload|formats? (do you|can i) upload)\b",
            q_lower
        )
        or re.search(r"\b(upload|supported)\b.*\b(data|dataset|file|files|formats?)\b", q_lower)
    ):
        return (UserIntent.PLATFORM_HELP, DATASET_UPLOAD_RESPONSE)

    # General platform capabilities and usage questions
    # Note: Includes "What can Sightloom help me analyze?", "What features does Sightloom have?", "How do I use this platform?"
    is_platform_help_query = bool(
        re.search(
            r"\b(what can (sightloom|datavyn|you|this platform) help (me )?analyze|"
            r"what can (sightloom|datavyn) (help|do|analyze)|"
            r"what can (this platform|you) do|"
            r"what features does (sightloom|datavyn) have|"
            r"what features (do you support|are available)|"
            r"explain (the )?features( available)?|"
            r"how (do i|to) use (this platform|sightloom|datavyn)|"
            r"how does (sightloom|datavyn) work|"
            r"help me understand (sightloom|datavyn)|"
            r"what are your capabilities|"
            r"platform guide|what are (sightloom|datavyn)\'?s? capabilities)\b",
            q_lower
        )
        or q_lower in ["help", "help me", "capabilities", "what can you do", "what can you do for me", "features"]
    )
    if is_platform_help_query:
        return (UserIntent.PLATFORM_HELP, PLATFORM_CAPABILITIES_RESPONSE)

    # -------------------------------------------------------------------------
    # Priority 4: Pure Greetings & Social Pleasantries
    # -------------------------------------------------------------------------
    greeting_patterns = [
        r"^(hi|hello|hey|howdy|good morning|good afternoon|good evening|greetings|sup|yo)\b[!?.]*$",
        r"^(hi|hello|hey)\s+(sightloom|datavyn|assistant|there|team|bot)[!?.]*$",
        r"^(how are you|how are you doing|hows it going|how\'s it going|what\'s up|whats up)[!?.]*$"
    ]
    if any(re.match(pat, q_lower) for pat in greeting_patterns):
        if re.search(r"\b(how are you|how are you doing|hows it going|how\'s it going)\b", q_lower):
            return (
                UserIntent.GREETING,
                "I'm doing well, thank you! I am ready to help you explore and analyze your data. What would you like to investigate today?"
            )
        return (
            UserIntent.GREETING,
            "Hello! I am Sightloom Assistant, your conversational Business Intelligence partner. How can I help you analyze your data today?"
        )

    # -------------------------------------------------------------------------
    # Priority 5: General Conversation & Identity
    # -------------------------------------------------------------------------
    if re.search(r"\b(who are you|what is (sightloom|datavyn)|tell me about yourself|who made you)\b", q_lower):
        return (
            UserIntent.GENERAL_CONVERSATION,
            "I am Sightloom Assistant, an AI-powered conversational Business Intelligence analyst. "
            "I help you explore, aggregate, and visualize your uploaded datasets through verified, "
            "deterministic statistical computations."
        )

    if re.search(r"^(thank you|thanks|thanks a lot|ty|thx|cheers|awesome|great job)[!?.]*$", q_lower):
        return (
            UserIntent.GENERAL_CONVERSATION,
            "You're very welcome! Let me know if you would like to run any further analyses or explore another metric."
        )

    if re.search(r"^(bye|goodbye|see you|see ya|cya|talk to you later)[!?.]*$", q_lower):
        return (
            UserIntent.GENERAL_CONVERSATION,
            "Goodbye! Have a great day and feel free to return whenever you need more data insights."
        )

    # -------------------------------------------------------------------------
    # Priority 6: General Dataset Exploration Guidance
    # -------------------------------------------------------------------------
    if re.search(r"\bhelp me understand (this |the )?(data|dataset)\b", q_lower) or re.search(r"\bhow (do i|to|can i) explore (this |the )?(data|dataset)\b", q_lower):
        return (UserIntent.CLARIFICATION, DATA_EXPLORATION_GUIDE)

    # -------------------------------------------------------------------------
    # Priority 7: Analytical Query Evaluation
    # -------------------------------------------------------------------------
    from app.analytics.assistant.plan_semantics import has_schema_value_mention

    schema_cols = extract_schema_column_names(schema_info or {})
    has_column_match = has_schema_column_mention(q_lower, schema_cols)
    has_value_match = has_schema_value_mention(q_lower, schema_info)

    # Explicit analytical verbs / operations (including common typos & conversational follow-ups)
    analytical_keywords = [
        # Aggregations / Descriptive
        r"\b(average|avg|mean|sum|total|median|min|minimum|max|maximum|count|how many|std|standard deviation|variance|performance|compare|comparison)\b",
        r"\b(revenu\w*|sales|amount|units?|qty|quantity|sold|sell|order\s+val\w*|order\s+vla\w*|aov|profit\w*|margin\w*|roi|rate|percentage|percent|pct|share|shares|proportion)\b",
        # Distributions & Outliers
        r"\b(outlier|outliers|anomal\w*|distribution|quantile|quantiles|percentile|percentiles|iqr|histogram)\b",
        # Relationships
        r"\b(correlat\w*|relationship|association|co-vari\w*|affect\w*|impact\w*|influence\w*)\b",
        # Rankings & Observations
        r"\b(top|highest|peak|bottom|lowest|least|fewest|fewer|best|worst|leading|most|slowest|fastest|longest|shortest|declin\w*|falling|dropping|shrink\w*|shrank|shrunk|contract\w*|grew|grow\w*|returned|return|churn|converted)\b",
        r"\b(observations?|values?|records?|rows?|orders?|customers?|drivers?|cases?|instances?)\b",
        # Thresholds, Nulls & Exclusions
        r"\b(greater than|less than|fewer than|exceeds?|more than|above|below|under|over|threshold|between|taking)\b",
        r"\b(filter|where|condition|excluding|exclude|except|without|other than|not|only|empty|blank|null)\b",
        r"\b(with\s+no|has\s+no|have\s+no|no\s+[a-z][a-z0-9_]*)\b",
        r"\b(\>|\<|\>\=|\<\=|\=\=|\!\=)\b",
        # Categorical & Grouping
        r"\b(group by|grouped by|breakdown|break down|per |across|by category|category proportions|value counts)\b",
        # Quality
        r"\b(missing|null|duplicate|duplicates|duplicated|distinct|unique count)\b",
        # Time Series & Explicit Period / Year / Quarter / Month mentions
        r"\b(trend|trends|monthly|daily|yearly|quarterly|month|quarter|year|week|period over period|over time)\b",
        r"\b(19\d{2}|20\d{2})\b",
        r"\b(q[1-4]|january|february|march|april|may|june|july|august|september|october|november|december)\b",
        # Summaries & Business Health
        r"\b(overview|summarize|summary|explore|recommend|recommendation|insights)\b",
        r"how\s+(?:is|are)\s+(?:my|the|our)?\s*(?:business|sales|revenue|company|store|performance|data)\s+doing",
        r"overall\s+(?:status|health|performance)",
        # Affirmative & follow-up replies (resolved against conversation history in query_planner)
        r"^(yeah|yes|yep|yup|sure|ok|okay|ok\s+do\s+it|do\s+it|go\s+ahead|please\s+do|proceed|run\s+it)[!?.]*$",
        r"^(and\s+(?:for|in|about|by)|what\s+about|how\s+about)\b",
    ]

    has_analytic_keyword = any(re.search(kw, q_lower) for kw in analytical_keywords)
    has_followup_history = bool(recent_messages) and bool(
        re.search(r"\b(only|excluding|except|without|instead|share|percentage|by\s+[a-z_]+)\b", q_lower)
    )

    if has_column_match or has_value_match or has_analytic_keyword or has_followup_history:
        return (UserIntent.ANALYTICAL_QUERY, None)

    # -------------------------------------------------------------------------
    # Priority 8: Ambiguous Requests (Clarification fallback)
    # -------------------------------------------------------------------------
    # Questions that have no column match, no analytical keyword, and are not greetings/help:
    return (
        UserIntent.CLARIFICATION,
        "Could you please clarify your question? "
        "You can ask me to calculate summary statistics, compare categories, detect outliers, or discover correlations across your dataset."
    )

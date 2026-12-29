/**
 * Dataset-Aware Analytical Inquiries Generator
 *
 * Inspects actual dataset metadata (numerical, categorical, and datetime columns)
 * to produce deterministic, relevant business and statistical questions without
 * hallucinating non-existent columns.
 *
 * Filters out queries already asked by the user in the session and provides
 * rotational candidates so suggestions never repeat.
 */

function normalizeText(text) {
    return (text || "").toLowerCase().replace(/[^a-z0-9]/g, "");
}

export function generateDatasetAwareSuggestions(profile, _datasetName = "", askedQueries = []) {
    const askedSet = new Set(
        (askedQueries || [])
            .filter(Boolean)
            .map((q) => (typeof q === "string" ? normalizeText(q) : ""))
            .filter(Boolean)
    );

    const isUnasked = (queryText) => {
        const key = normalizeText(queryText);
        return !askedSet.has(key);
    };

    if (!profile || !Array.isArray(profile.columns) || profile.columns.length === 0) {
        const fallbackPool = [
            { title: "Summary Statistics", query: "What are the key statistical metrics for this dataset?" },
            { title: "Data Quality", query: "Are there any missing or null records in this dataset?" },
            { title: "Detect Outliers", query: "Are there any outliers or unusual values?" },
            { title: "Row Count", query: "How many total records and columns are in this dataset?" },
            { title: "Duplicate Check", query: "Are there any duplicate rows in this dataset?" },
            { title: "Distribution Overview", query: "What is the distribution of the key numerical columns?" },
            { title: "Correlation Overview", query: "Which columns have strong correlations with each other?" }
        ];
        return fallbackPool.filter((item) => isUnasked(item.query)).slice(0, 4);
    }

    const columns = profile.columns;

    const numericCols = [];
    const categoricalCols = [];
    const datetimeCols = [];

    columns.forEach((c) => {
        const colName = c.column || c.name;
        if (!colName) return;

        const nameLower = colName.toLowerCase();
        const isId =
            c.is_potential_identifier ||
            nameLower.endsWith("id") ||
            nameLower === "id" ||
            nameLower.endsWith("_id");

        const dtype = (c.data_type || "").toLowerCase();
        const stype = (c.semantic_type || "").toLowerCase();

        if (dtype.includes("date") || dtype.includes("time") || stype === "datetime" || nameLower.includes("date")) {
            datetimeCols.push(colName);
        } else if (
            (dtype.includes("int") || dtype.includes("float") || dtype.includes("num") || stype === "numeric" || c.statistics != null) &&
            !isId
        ) {
            numericCols.push(colName);
        } else if (
            (dtype.includes("char") || dtype.includes("str") || dtype === "object" || stype === "categorical" || stype === "text") &&
            !isId
        ) {
            categoricalCols.push(colName);
        }
    });

    // Helper for readable titles
    const toReadable = (str) =>
        str ? str.replace(/_/g, " ").replace(/\b\w/g, (l) => l.toUpperCase()) : "";

    // Candidate inquiries pool
    const candidates = [];

    // Prioritize high-value business/target columns
    const targetKeywords = ["quality", "target", "score", "revenue", "sales", "profit", "price", "amount", "total"];
    const targetCols = numericCols.filter((c) => targetKeywords.some((k) => c.toLowerCase().includes(k)));
    const primaryNum = targetCols[0] || numericCols[0];
    const otherNums = numericCols.filter((c) => c !== primaryNum);

    // 1. Primary numerical metrics (average, distribution, outliers, max, min)
    if (primaryNum) {
        candidates.push({
            title: `Average ${toReadable(primaryNum)}`,
            query: `What is the average ${primaryNum}?`
        });
    }

    // 2. Correlation Analysis
    if (numericCols.length >= 2) {
        const qualityCol = numericCols.find((c) => c.toLowerCase() === "quality");
        if (qualityCol) {
            candidates.push({
                title: "Quality Correlation",
                query: `Which attributes correlate most strongly with ${qualityCol}?`
            });
        }
        if (primaryNum && otherNums.length > 0) {
            candidates.push({
                title: `Correlation with ${toReadable(otherNums[0])}`,
                query: `What is the correlation between ${primaryNum} and ${otherNums[0]}?`
            });
        }
        if (otherNums.length >= 2) {
            candidates.push({
                title: `Correlation Analysis`,
                query: `What is the correlation between ${otherNums[0]} and ${otherNums[1]}?`
            });
        }
    }

    // 3. Outlier Detection
    const outlierCols = numericCols.filter((c) => {
        const stats = columns.find((col) => (col.column || col.name) === c)?.statistics;
        return stats && stats.std > 0;
    });
    const selectedOutlierCol = outlierCols.find((c) => c !== primaryNum) || outlierCols[0] || primaryNum;
    if (selectedOutlierCol) {
        candidates.push({
            title: `Outliers in ${toReadable(selectedOutlierCol)}`,
            query: `Are there outliers in ${selectedOutlierCol}?`
        });
    }

    // 4. Categorical Breakdown OR Distribution
    if (categoricalCols.length > 0 && primaryNum) {
        candidates.push({
            title: `${toReadable(primaryNum)} by ${toReadable(categoricalCols[0])}`,
            query: `Which ${categoricalCols[0]} has the highest ${primaryNum}?`
        });
    }

    // 5. Distribution of primary or secondary numerical column
    const distCol = otherNums[0] || primaryNum;
    if (distCol) {
        candidates.push({
            title: `${toReadable(distCol)} Distribution`,
            query: `What is the distribution of ${distCol}?`
        });
    }

    // 6. Temporal Trend
    if (datetimeCols.length > 0 && primaryNum) {
        candidates.push({
            title: `${toReadable(primaryNum)} Trend`,
            query: `Show monthly trend for ${primaryNum}.`
        });
    }

    // 7. Secondary / Rotational metrics across remaining columns
    otherNums.forEach((numCol) => {
        candidates.push({
            title: `Average ${toReadable(numCol)}`,
            query: `What is the average ${numCol}?`
        });
        candidates.push({
            title: `Outliers in ${toReadable(numCol)}`,
            query: `Are there outliers in ${numCol}?`
        });
        candidates.push({
            title: `Distribution of ${toReadable(numCol)}`,
            query: `What is the distribution of ${numCol}?`
        });
    });

    if (categoricalCols.length > 1 && primaryNum) {
        candidates.push({
            title: `Compare across ${toReadable(categoricalCols[1])}`,
            query: `Compare ${primaryNum} across ${categoricalCols[1]}.`
        });
    }

    // 8. Quality & structural dataset checks
    candidates.push({
        title: "Missing Values Check",
        query: "Are there any missing or null records in this dataset?"
    });
    candidates.push({
        title: "Duplicate Check",
        query: "Are there any duplicate rows in this dataset?"
    });
    candidates.push({
        title: "Record Count",
        query: "How many total records and columns are in this dataset?"
    });

    // Deduplicate candidates by normalized query and filter unasked
    const seen = new Set();
    const freshSuggestions = [];

    for (const item of candidates) {
        const normKey = normalizeText(item.query);
        if (!normKey || seen.has(normKey)) continue;
        seen.add(normKey);

        if (isUnasked(item.query)) {
            freshSuggestions.push(item);
            if (freshSuggestions.length >= 6) {
                break;
            }
        }
    }

    return freshSuggestions;
}

import DatasetUpload from "../components/DatasetUpload";
import GlassSelect from "../components/common/GlassSelect";
import { useEffect, useMemo, useState } from "react";
import API from "../services/api";
import AdvancedEDA from "../components/AdvancedEDA";
import {
    ResponsiveContainer,
    BarChart,
    Bar,
    XAxis,
    YAxis,
    CartesianGrid,
    Tooltip
} from "recharts";

const cardStyle =
    "rounded-xl border border-slate-800 bg-slate-900 p-5";

function StatCard({ label, value, description }) {
    return (
        <div className={cardStyle}>
            <p className="text-sm text-slate-400">{label}</p>
            <h2 className="mt-2 text-3xl font-bold text-white">
                {value ?? 0}
            </h2>
            <p className="mt-2 text-xs text-slate-500">
                {description}
            </p>
        </div>
    );
}

function ChartCard({ title, children }) {
    return (
        <div className={`${cardStyle} min-w-0`}>
            <h3 className="mb-5 font-semibold text-white">{title}</h3>
            <div className="h-72 w-full">
                {children}
            </div>
        </div>
    );
}

export default function EDA() {
    const [token, setToken] = useState(
        sessionStorage.getItem("sightloom_token") || sessionStorage.getItem("datavyn_token") || ""
    );

    const [datasets, setDatasets] = useState([]);
    const [selectedId, setSelectedId] = useState("");
    const [profile, setProfile] = useState(null);
    const [filterOptions, setFilterOptions] = useState({});
    const [selectedFilters, setSelectedFilters] = useState({});
    const [filteredAdvanced, setFilteredAdvanced] = useState(null);
    const [applyingFilters, setApplyingFilters] = useState(false);
    const [filterError, setFilterError] = useState("");

    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");
    const [connected, setConnected] = useState(false);

    // Load datasets after authentication
    const fetchDatasets = async () => {
        setLoading(true);
        setError("");
        setProfile(null);

        try {
            const response = await API.get("/datasets/");

            setDatasets(response.data);
            setConnected(true);

            if (response.data.length > 0) {
                setSelectedId(String(response.data[0].id));
            } else {
                setSelectedId("");
            }
        } catch (err) {
            setConnected(false);
            setDatasets([]);
            setError(
                err.response?.data?.detail ||
                "Unable to load datasets. Check your JWT token."
            );
        } finally {
            setLoading(false);
        }
    };

    const connect = async (event) => {
        event.preventDefault();

        if (!token.trim()) {
            setError("Please enter your access token.");
            return;
        }

        sessionStorage.setItem("sightloom_token", token.trim());
        sessionStorage.setItem("datavyn_token", token.trim());
        await fetchDatasets();
    };

    // Fetch profile whenever selected dataset changes

    useEffect(() => {
        if (!connected || !selectedId) {
            setProfile(null);
            setFilterOptions({});
            setSelectedFilters({});
            setFilteredAdvanced(null);
            return;
        }

        let cancelled = false;

        const fetchDatasetData = async () => {
            setLoading(true);
            setError("");
            setFilterError("");
            setProfile(null);
            setFilteredAdvanced(null);
            setSelectedFilters({});

            try {
                const [profileResponse, filtersResponse] =
                    await Promise.all([
                        API.get(`/datasets/${selectedId}/profile`),
                        API.get(`/datasets/${selectedId}/filters`)
                    ]);

                if (!cancelled) {
                    setProfile(profileResponse.data);
                    setFilterOptions(filtersResponse.data.filters || {});
                }
            } catch (err) {
                if (!cancelled) {
                    setError(
                        err.response?.data?.detail ||
                        "Unable to load dataset or filter options."
                    );
                }
            } finally {
                if (!cancelled) {
                    setLoading(false);
                }
            }
        };

        fetchDatasetData();

        return () => {
            cancelled = true;
        };
    }, [connected, selectedId]);



    const applyFilters = async () => {
        if (!selectedId) return;

        setApplyingFilters(true);
        setFilterError("");

        const filters = {};

        Object.entries(selectedFilters).forEach(([column, values]) => {
            if (values.length > 0) {
                filters[column] = values;
            }
        });

        try {
            const response = await API.post(
                `/datasets/${selectedId}/analyze`,
                { filters }
            );

            setProfile(response.data.profile);
            setFilteredAdvanced(response.data.advanced_eda);
        } catch (err) {
            setFilterError(
                err.response?.data?.detail ||
                "Unable to apply filters."
            );
        } finally {
            setApplyingFilters(false);
        }
    };


    const exportFilteredCSV = async () => {
        if (!selectedId) return;

        setApplyingFilters(true);
        setFilterError("");

        const filters = {};

        Object.entries(selectedFilters).forEach(([column, values]) => {
            if (values.length > 0) {
                filters[column] = values;
            }
        });

        try {
            const response = await API.post(
                `/datasets/${selectedId}/export`,
                { filters },
                { responseType: "blob" }
            );

            const blob = new Blob(
                [response.data],
                { type: "text/csv;charset=utf-8;" }
            );

            const url = window.URL.createObjectURL(blob);
            const link = document.createElement("a");

            link.href = url;
            link.download = `sightloom_dataset_${selectedId}.csv`;

            document.body.appendChild(link);
            link.click();
            link.remove();

            window.URL.revokeObjectURL(url);
        } catch (err) {
            setFilterError(
                "Unable to export the filtered dataset."
            );
        } finally {
            setApplyingFilters(false);
        }
    };



    const resetFilters = async () => {
        setSelectedFilters({});
        setFilterError("");
        setApplyingFilters(true);

        try {
            const response = await API.get(
                `/datasets/${selectedId}/profile`
            );

            setProfile(response.data);
            setFilteredAdvanced(null);
        } catch (err) {
            setFilterError(
                "Unable to reset dataset filters."
            );
        } finally {
            setApplyingFilters(false);
        }
    };

    const updateFilter = (column, valueOrEvent) => {
        let values = [];
        if (typeof valueOrEvent === "string") {
            values = valueOrEvent ? [valueOrEvent] : [];
        } else if (valueOrEvent?.target?.selectedOptions) {
            values = Array.from(valueOrEvent.target.selectedOptions, (option) => option.value).filter(Boolean);
        } else if (valueOrEvent?.target?.value !== undefined) {
            values = valueOrEvent.target.value ? [valueOrEvent.target.value] : [];
        }

        setSelectedFilters((previous) => ({
            ...previous,
            [column]: values
        }));
    };


    const columns = profile?.columns || [];

    const missingData = useMemo(
        () =>
            columns.map((column) => ({
                name: column.column,
                missing: column.missing_count
            })),
        [columns]
    );

    const uniqueData = useMemo(
        () =>
            columns.map((column) => ({
                name: column.column,
                unique: column.unique_count
            })),
        [columns]
    );

    const numericColumns = columns.filter(
        (column) => column.statistics
    );

    const categoricalColumns = columns.filter(
        (column) => column.top_values?.length
    );

    const selectedDataset = datasets.find(
        (dataset) => String(dataset.id) === selectedId
    );

    const logout = () => {
        sessionStorage.removeItem("sightloom_token");
        sessionStorage.removeItem("datavyn_token");
        setToken("");
        setDatasets([]);
        setSelectedId("");
        setProfile(null);
        setConnected(false);
        setError("");
    };

    return (
        <div className="min-h-screen bg-[#080D18] text-slate-100">

            {/* Sidebar and Header */}
            <header className="border-b border-slate-800 px-6 py-5">
                <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4">
                    <div>
                        <h1 className="text-2xl font-bold tracking-wider">
                            DATA<span className="text-cyan-400">VYN</span>
                        </h1>
                        <p className="mt-1 text-xs text-slate-500">
                            Turn data into direction.
                        </p>
                    </div>

                    {connected && (
                        <button
                            onClick={logout}
                            className="rounded-lg border border-slate-700 px-4 py-2 text-sm hover:bg-slate-800"
                        >
                            Disconnect
                        </button>
                    )}
                </div>
            </header>

            <main className="mx-auto max-w-7xl space-y-7 px-6 py-8">

                {/* Authentication */}
                {!connected && (
                    <form
                        onSubmit={connect}
                        className={`${cardStyle} max-w-2xl`}
                    >
                        <h2 className="text-xl font-semibold">
                            Connect your Sightloom account
                        </h2>

                        <p className="mt-2 text-sm text-slate-400">
                            Paste your JWT access token obtained from the
                            authentication API.
                        </p>

                        <input
                            type="password"
                            value={token}
                            onChange={(e) => setToken(e.target.value)}
                            placeholder="Paste your access token"
                            className="mt-5 w-full rounded-lg border border-slate-700 bg-slate-950 px-4 py-3 outline-none focus:border-cyan-400"
                        />

                        <button
                            type="submit"
                            disabled={loading}
                            className="mt-4 rounded-lg bg-cyan-500 px-6 py-3 font-semibold text-slate-950 hover:bg-cyan-400 disabled:opacity-50"
                        >
                            {loading ? "Connecting..." : "Connect account"}
                        </button>
                    </form>
                )}

                {/* Dataset selector */}
                {connected && (
                    <>
                        <DatasetUpload onUploaded={fetchDatasets} />
                        <section className="flex flex-wrap items-end justify-between gap-4">
                            <div>
                                <p className="text-sm text-cyan-400">
                                    DATA WORKSPACE
                                </p>
                                <h2 className="mt-2 text-3xl font-bold">
                                    Exploratory Data Analysis
                                </h2>
                                <p className="mt-2 text-slate-400">
                                    Understand your dataset at a glance.
                                </p>
                            </div>

                            <div className="min-w-64">
                                <label className="mb-2 block text-sm text-slate-400">
                                    Select dataset
                                </label>

                                <GlassSelect
                                    value={selectedId}
                                    onChange={(e) => setSelectedId(e.target.value)}
                                    className="w-full rounded-lg border border-slate-700 bg-slate-900 px-4 py-3"
                                >
                                    {datasets.length === 0 && (
                                        <option value="">No datasets found</option>
                                    )}

                                    {datasets.map((dataset) => (
                                        <option key={dataset.id} value={dataset.id}>
                                            {dataset.name}
                                        </option>
                                    ))}
                                </GlassSelect>
                            </div>
                        </section>

                        {/* Interactive Dataset Filters */}
                        {selectedId && (
                            <section className={cardStyle}>
                                <div className="mb-5">
                                    <p className="text-sm text-cyan-400">
                                        DATA EXPLORER
                                    </p>

                                    <h3 className="mt-2 text-xl font-semibold text-white">
                                        Interactive filters
                                    </h3>

                                    <p className="mt-1 text-sm text-slate-400">
                                        Filter your dataset to generate focused analytics.
                                    </p>
                                </div>

                                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                                    {Object.entries(filterOptions).map(([column, options]) => {
                                        if (!options || options.length === 0) return null;

                                        const label = column
                                            .replace(/_/g, " ")
                                            .replace(/\b\w/g, (char) => char.toUpperCase());

                                        return (
                                            <div key={column}>
                                                <label className="mb-2 block text-sm text-slate-400">
                                                    {label}
                                                </label>

                                                <GlassSelect
                                                    value={selectedFilters[column]?.[0] || ""}
                                                    onChange={(e) =>
                                                        updateFilter(column, e.target.value)
                                                    }
                                                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-4 py-3 text-white outline-none focus:border-cyan-400"
                                                >
                                                    <option value="">All</option>

                                                    {options.map((option) => (
                                                        <option key={option} value={option}>
                                                            {option}
                                                        </option>
                                                    ))}
                                                </GlassSelect>
                                            </div>
                                        );
                                    })}
                                </div>

                                {Object.keys(filterOptions).length === 0 && (
                                    <p className="text-sm text-slate-500">
                                        No discrete category filters available for this dataset.
                                    </p>
                                )}

                                {filterError && (
                                    <p className="mt-4 text-sm text-red-400">
                                        {filterError}
                                    </p>
                                )}

                                <div className="mt-6 flex flex-wrap gap-3">
                                    <button
                                        onClick={applyFilters}
                                        disabled={applyingFilters}
                                        className="rounded-lg bg-cyan-500 px-6 py-3 font-semibold text-slate-950 hover:bg-cyan-400 disabled:opacity-50"
                                    >
                                        {applyingFilters ? "Analyzing..." : "Apply filters"}
                                    </button>

                                    <button
                                        onClick={resetFilters}
                                        disabled={applyingFilters}
                                        className="rounded-lg border border-slate-700 px-6 py-3 text-white hover:bg-slate-800 disabled:opacity-50"
                                    >
                                        Reset filters
                                    </button>
                                </div>
                            </section>
                        )}


                        {datasets.length === 0 && (
                            <div className={cardStyle}>
                                No datasets uploaded yet. Upload a CSV or Excel
                                file through the backend first.
                            </div>
                        )}

                        {loading && (
                            <p className="text-cyan-400">
                                Analyzing dataset...
                            </p>
                        )}

                        {profile && (
                            <>
                                {/* Overview cards */}
                                <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                                    <StatCard
                                        label="Total rows"
                                        value={profile.overview.total_rows.toLocaleString()}
                                        description="Records in dataset"
                                    />

                                    <StatCard
                                        label="Total columns"
                                        value={profile.overview.total_columns}
                                        description="Features detected"
                                    />

                                    <StatCard
                                        label="Missing values"
                                        value={profile.overview.missing_values.toLocaleString()}
                                        description="Empty or null cells"
                                    />

                                    <StatCard
                                        label="Duplicate rows"
                                        value={profile.overview.duplicate_rows.toLocaleString()}
                                        description={`${profile.overview.duplicate_percentage}% of records`}
                                    />
                                </section>

                                {/* Charts */}
                                <section className="grid grid-cols-1 gap-5 lg:grid-cols-2">

                                    <ChartCard title="Missing values by column">
                                        <ResponsiveContainer width="100%" height="100%">
                                            <BarChart data={missingData}>
                                                <CartesianGrid strokeDasharray="3 3" stroke="#334155" />
                                                <XAxis
                                                    dataKey="name"
                                                    stroke="#94a3b8"
                                                    tick={{ fontSize: 11 }}
                                                    angle={-20}
                                                    textAnchor="end"
                                                    height={65}
                                                />
                                                <YAxis stroke="#94a3b8" allowDecimals={false} />
                                                <Tooltip />
                                                <Bar
                                                    dataKey="missing"
                                                    fill="#06b6d4"
                                                    radius={[5, 5, 0, 0]}
                                                />
                                            </BarChart>
                                        </ResponsiveContainer>
                                    </ChartCard>


                                    <ChartCard title="Unique values by column">
                                        <ResponsiveContainer width="100%" height="100%">
                                            <BarChart
                                                data={[...uniqueData].sort((a, b) => a.unique - b.unique)}
                                                layout="vertical"
                                                margin={{ left: 25, right: 35, top: 5, bottom: 5 }}
                                            >
                                                <CartesianGrid
                                                    strokeDasharray="3 3"
                                                    stroke="#334155"
                                                />

                                                <XAxis
                                                    type="number"
                                                    allowDecimals={false}
                                                    stroke="#94a3b8"
                                                    tick={{ fontSize: 11 }}
                                                    tickFormatter={(value) =>
                                                        Number(value).toLocaleString()
                                                    }
                                                />

                                                <YAxis
                                                    type="category"
                                                    dataKey="name"
                                                    stroke="#94a3b8"
                                                    width={150}
                                                    tick={{ fontSize: 11 }}
                                                />

                                                <Tooltip
                                                    cursor={false}
                                                    contentStyle={{
                                                        backgroundColor: "#0f172a",
                                                        border: "1px solid #334155",
                                                        borderRadius: "10px",
                                                        color: "#ffffff"
                                                    }}
                                                    formatter={(value) => [
                                                        Number(value).toLocaleString(),
                                                        "Unique values"
                                                    ]}
                                                />

                                                <Bar
                                                    dataKey="unique"
                                                    fill="#8b5cf6"
                                                    radius={[0, 5, 5, 0]}
                                                    maxBarSize={28}
                                                />
                                            </BarChart>
                                        </ResponsiveContainer>
                                    </ChartCard>


                                </section>

                                {/* Numeric statistics */}
                                <section>
                                    <h3 className="mb-4 text-xl font-semibold">
                                        Numeric column statistics
                                    </h3>

                                    {numericColumns.length === 0 ? (
                                        <div className={cardStyle}>
                                            No numeric columns detected.
                                        </div>
                                    ) : (
                                        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                                            {numericColumns.map((column) => (
                                                <div key={column.column} className={cardStyle}>
                                                    <h4 className="mb-4 font-semibold text-cyan-400">
                                                        {column.column}
                                                    </h4>

                                                    <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
                                                        {Object.entries(column.statistics).map(
                                                            ([key, value]) => (
                                                                <div key={key}>
                                                                    <p className="text-xs capitalize text-slate-500">
                                                                        {key}
                                                                    </p>
                                                                    <p className="mt-1 break-all font-semibold">
                                                                        {Number(value).toLocaleString(
                                                                            undefined,
                                                                            { maximumFractionDigits: 2 }
                                                                        )}
                                                                    </p>
                                                                </div>
                                                            )
                                                        )}
                                                    </div>
                                                </div>
                                            ))}
                                        </div>
                                    )}
                                </section>

                                {/* Categorical distributions */}
                                <section>
                                    <h3 className="mb-4 text-xl font-semibold">
                                        Categorical distributions
                                    </h3>

                                    {categoricalColumns.length === 0 ? (
                                        <div className={cardStyle}>
                                            No categorical columns detected.
                                        </div>
                                    ) : (
                                        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
                                            {categoricalColumns.map((column) => (
                                                <ChartCard
                                                    key={column.column}
                                                    title={`Top values: ${column.column}`}
                                                >
                                                    <ResponsiveContainer width="100%" height="100%">
                                                        <BarChart data={column.top_values}>
                                                            <CartesianGrid strokeDasharray="3 3" stroke="#334155" />
                                                            <XAxis
                                                                dataKey="value"
                                                                stroke="#94a3b8"
                                                                tick={{ fontSize: 11 }}
                                                            />
                                                            <YAxis stroke="#94a3b8" allowDecimals={false} />
                                                            <Tooltip />
                                                            <Bar
                                                                dataKey="count"
                                                                fill="#10b981"
                                                                radius={[5, 5, 0, 0]}
                                                            />
                                                        </BarChart>
                                                    </ResponsiveContainer>
                                                </ChartCard>
                                            ))}
                                        </div>
                                    )}
                                </section>

                                {/* Column details */}
                                <section className={cardStyle}>
                                    <h3 className="mb-5 text-xl font-semibold">
                                        Column overview
                                    </h3>

                                    <div className="overflow-x-auto">
                                        <table className="w-full text-left text-sm">
                                            <thead className="border-b border-slate-700 text-slate-400">
                                                <tr>
                                                    <th className="p-3">Column</th>
                                                    <th className="p-3">Type</th>
                                                    <th className="p-3">Missing</th>
                                                    <th className="p-3">Unique</th>
                                                </tr>
                                            </thead>

                                            <tbody>
                                                {columns.map((column) => (
                                                    <tr
                                                        key={column.column}
                                                        className="border-b border-slate-800"
                                                    >
                                                        <td className="p-3 font-medium">
                                                            {column.column}
                                                        </td>
                                                        <td className="p-3 text-slate-400">
                                                            {column.data_type}
                                                        </td>
                                                        <td className="p-3">
                                                            {column.missing_count}
                                                            <span className="ml-1 text-slate-500">
                                                                ({column.missing_percentage}%)
                                                            </span>
                                                        </td>
                                                        <td className="p-3">
                                                            {column.unique_count}
                                                        </td>
                                                    </tr>
                                                ))}
                                            </tbody>
                                        </table>
                                    </div>
                                </section>
                            </>
                        )}

                        {selectedDataset && (
                            <p className="text-xs text-slate-500">
                                Analyzing: {selectedDataset.original_filename}
                            </p>
                        )}
                        <AdvancedEDA
                            datasetId={selectedId}
                            analytics={filteredAdvanced}
                        />
                    </>
                )}

                {error && (
                    <div className="rounded-lg border border-red-800 bg-red-950/40 p-4 text-sm text-red-300">
                        {error}
                    </div>
                )}

            </main>
        </div>
    );
}

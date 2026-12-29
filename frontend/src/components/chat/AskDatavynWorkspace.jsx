import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
    createChatConversation,
    deleteChatConversation,
    getAiProvidersStatus,
    getChatConversation,
    getChatConversations,
    getDatasetProfile,
    renameChatConversation,
    sendChatMessage
} from "../../services/api";
import { generateDatasetAwareSuggestions } from "../../utils/suggestionGenerator";

import AnalyticsPanel from "./AnalyticsPanel";
import ChatHeader from "./ChatHeader";
import ChatMessagesPanel from "./ChatMessagesPanel";
import ChatSidebar from "./ChatSidebar";

export default function AskDatavynWorkspace({
    datasets = [],
    selectedDatasetId,
    onSelectDataset,
    onBackToDashboard,
    onNavigateExplorations,
    onOpenUpload,
    user = null,
    embedded = false,
    initialProfile = null,
    initialQuestion = "",
    onConsumeInitialQuestion
}) {
    // -------------------------------------------------------------------------
    // Workspace State
    // -------------------------------------------------------------------------
    const [conversations, setConversations] = useState([]);
    const [selectedConversationId, setSelectedConversationId] = useState("");
    const [currentConversation, setCurrentConversation] = useState(null);
    const [messages, setMessages] = useState([]);

    // UI Panel States
    const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
    const [analyticsOpen, setAnalyticsOpen] = useState(false);
    const [selectedModel, setSelectedModel] = useState("sightloom-auto");

    const isPremiumUser = Boolean(
        user?.is_premium ||
        user?.plan === "pro" ||
        user?.plan === "premium" ||
        user?.subscription_tier === "pro" ||
        user?.subscription_tier === "premium"
    );

    // Active Analytical Finding State for Right Panel
    const [activeResult, setActiveResult] = useState(null);
    const [activePlan, setActivePlan] = useState(null);
    const [activeMsgId, setActiveMsgId] = useState(null);

    // Dataset Metadata Profile State for Dataset-Aware Suggestions
    const [datasetProfile, setDatasetProfile] = useState(
        initialProfile && String(initialProfile.dataset_id) === String(selectedDatasetId)
            ? initialProfile
            : null
    );

    // Loading & Status States
    const [loadingConversations, setLoadingConversations] = useState(false);
    const [loadingMessages, setLoadingMessages] = useState(false);
    const [sending, setSending] = useState(false);
    const [error, setError] = useState(null);
    const [lastFailedQuestion, setLastFailedQuestion] = useState("");
    const [lastAskedQuery, setLastAskedQuery] = useState("");
    const [aiStatus, setAiStatus] = useState(null);

    const activeDatasetIdRef = useRef(selectedDatasetId);
    const activeConvIdRef = useRef(selectedConversationId);
    const skipNextConvFetchRef = useRef(false);
    const sendingRef = useRef(false);
    const convReqSeqRef = useRef(0);
    const msgReqSeqRef = useRef(0);

    useEffect(() => {
        activeDatasetIdRef.current = selectedDatasetId;
    }, [selectedDatasetId]);

    useEffect(() => {
        activeConvIdRef.current = selectedConversationId;
    }, [selectedConversationId]);

    const activeDataset = datasets.find((d) => String(d.id) === String(selectedDatasetId)) || null;

    // -------------------------------------------------------------------------
    // Fetch Dataset Profile for Suggestions when Dataset Changes
    // -------------------------------------------------------------------------
    useEffect(() => {
        if (!selectedDatasetId) {
            setDatasetProfile(null);
            return;
        }

        if (initialProfile && String(initialProfile.dataset_id) === String(selectedDatasetId)) {
            setDatasetProfile(initialProfile);
            return;
        }

        // Immediately purge previous dataset profile to prevent stale columns from leaking
        setDatasetProfile(null);

        let mounted = true;
        const currentTargetId = selectedDatasetId;
        const fetchProfile = async () => {
            try {
                const res = await getDatasetProfile(currentTargetId);
                if (mounted && String(currentTargetId) === String(selectedDatasetId) && res?.data) {
                    setDatasetProfile(res.data);
                }
            } catch {
                // If profile fails to load, fallback suggestions will be used
            }
        };
        fetchProfile();
        return () => {
            mounted = false;
        };
    }, [selectedDatasetId, initialProfile]);

    // Immediately clear active analytical result, conversation ID, and messages when dataset changes
    useEffect(() => {
        setSelectedConversationId("");
        setActiveResult(null);
        setActivePlan(null);
        setActiveMsgId(null);
        setMessages([]);
        setCurrentConversation(null);
        setError(null);
        setLastFailedQuestion("");
    }, [selectedDatasetId]);

    // Extract list of questions already asked by the user in this conversation
    const askedQueries = useMemo(() => {
        return messages
            .filter((m) => m.role === "user" && m.content)
            .map((m) => m.content.trim());
    }, [messages]);

    // Generate dynamic dataset-aware suggestions (excluding used questions)
    const suggestions = useMemo(() => {
        return generateDatasetAwareSuggestions(
            datasetProfile,
            activeDataset?.original_filename || activeDataset?.name,
            askedQueries
        );
    }, [datasetProfile, activeDataset, askedQueries]);

    // -------------------------------------------------------------------------
    // 1. Fetch AI Infrastructure Operational Status
    // -------------------------------------------------------------------------
    const fetchAiStatus = useCallback(async () => {
        try {
            const res = await getAiProvidersStatus();
            if (res?.data) {
                setAiStatus(res.data);
            }
        } catch {
            // Non-critical; status remains null (deterministic fallback)
        }
    }, []);

    useEffect(() => {
        fetchAiStatus();
    }, [fetchAiStatus]);

    // -------------------------------------------------------------------------
    // 2. Load Conversations for Active Dataset
    // -------------------------------------------------------------------------
    const loadConversations = useCallback(async (selectNewest = false) => {
        if (!selectedDatasetId) {
            setConversations([]);
            setSelectedConversationId("");
            return;
        }

        const reqSeq = ++convReqSeqRef.current;
        const targetDsId = selectedDatasetId;
        setLoadingConversations(true);
        setError(null);
        try {
            const res = await getChatConversations(targetDsId);
            if (reqSeq !== convReqSeqRef.current || String(activeDatasetIdRef.current) !== String(targetDsId)) return;
            const list = res.data || [];
            setConversations(list);

            if (list.length > 0) {
                if (selectNewest) {
                    setSelectedConversationId(String(list[0].id));
                } else {
                    setSelectedConversationId((prev) => {
                        const exists = list.some((c) => String(c.id) === String(prev));
                        return exists ? prev : String(list[0].id);
                    });
                }
            } else {
                setSelectedConversationId("");
                setCurrentConversation(null);
                setMessages([]);
                setActiveResult(null);
                setActivePlan(null);
            }
        } catch (err) {
            if (reqSeq === convReqSeqRef.current && String(activeDatasetIdRef.current) === String(targetDsId)) {
                setError(err.response?.data?.detail || "Failed to load conversations for this dataset.");
            }
        } finally {
            if (reqSeq === convReqSeqRef.current) {
                setLoadingConversations(false);
            }
        }
    }, [selectedDatasetId]);

    useEffect(() => {
        loadConversations();
    }, [loadConversations]);

    // -------------------------------------------------------------------------
    // 3. Load Conversation Details & Message History
    // -------------------------------------------------------------------------
    const loadConversationDetails = useCallback(async (convId) => {
        if (!convId || !selectedDatasetId) {
            setCurrentConversation(null);
            setMessages([]);
            return;
        }

        const reqSeq = ++msgReqSeqRef.current;
        const targetDsId = selectedDatasetId;
        setLoadingMessages(true);
        setError(null);
        try {
            const res = await getChatConversation(targetDsId, convId);
            // Ignore response if user switched conversation or dataset in the meantime
            if (
                reqSeq !== msgReqSeqRef.current ||
                String(activeDatasetIdRef.current) !== String(targetDsId) ||
                String(convId) !== String(activeConvIdRef.current)
            ) return;
            const data = res.data;
            setCurrentConversation(data);
            const msgList = data.messages || [];
            setMessages(msgList);

            // Check whether the latest message in the conversation has analytical data
            const lastMsg = msgList[msgList.length - 1];
            if (
                lastMsg &&
                lastMsg.role === "assistant" &&
                lastMsg.execution_result &&
                (!lastMsg.execution_result.is_empty ||
                    lastMsg.execution_result.summary_metric !== null ||
                    (lastMsg.execution_result.data_points && lastMsg.execution_result.data_points.length > 0))
            ) {
                setActiveResult(lastMsg.execution_result);
                setActivePlan(lastMsg.query_plan);
                setActiveMsgId(lastMsg.id);
                setAnalyticsOpen(true);
            } else {
                // If latest message is a clarification, greeting, or empty, clear active analytical result
                setActiveResult(null);
                setActivePlan(null);
                setActiveMsgId(null);
                setAnalyticsOpen(false);
            }
        } catch (err) {
            if (
                reqSeq === msgReqSeqRef.current &&
                String(activeDatasetIdRef.current) === String(targetDsId) &&
                String(convId) === String(activeConvIdRef.current)
            ) {
                setError(err.response?.data?.detail || "Failed to load conversation messages.");
            }
        } finally {
            if (reqSeq === msgReqSeqRef.current) {
                setLoadingMessages(false);
            }
        }
    }, [selectedDatasetId]);

    useEffect(() => {
        if (skipNextConvFetchRef.current) {
            skipNextConvFetchRef.current = false;
            return;
        }
        // Immediately reset messages and analytical state when switching conversations
        setActiveResult(null);
        setActivePlan(null);
        setActiveMsgId(null);
        setMessages([]);
        if (selectedConversationId) {
            loadConversationDetails(selectedConversationId);
        } else {
            setCurrentConversation(null);
        }
    }, [selectedConversationId, loadConversationDetails]);

    // -------------------------------------------------------------------------
    // 4. Create New Conversation
    // -------------------------------------------------------------------------
    const handleCreateConversation = async () => {
        if (!selectedDatasetId || sendingRef.current || sending) return;
        setError(null);
        setLastFailedQuestion("");
        try {
            const res = await createChatConversation(selectedDatasetId, "New Analysis");
            const newConv = res.data;
            skipNextConvFetchRef.current = true;
            setConversations((prev) => [newConv, ...prev]);
            setSelectedConversationId(String(newConv.id));
            setCurrentConversation(newConv);
            setMessages([]);
            setActiveResult(null);
            setActivePlan(null);
            setActiveMsgId(null);
            setAnalyticsOpen(false);
        } catch (err) {
            setError(err.response?.data?.detail || "Failed to create conversation.");
        }
    };

    // -------------------------------------------------------------------------
    // 5. Delete Conversation
    // -------------------------------------------------------------------------
    const handleDeleteConversation = async (convId) => {
        if (!selectedDatasetId || !convId) return;
        try {
            await deleteChatConversation(selectedDatasetId, convId);
            setConversations((prev) => prev.filter((c) => String(c.id) !== String(convId)));
            if (String(selectedConversationId) === String(convId)) {
                loadConversations(true);
            }
        } catch (err) {
            setError(err.response?.data?.detail || "Failed to delete conversation.");
        }
    };

    // -------------------------------------------------------------------------
    // 5b. Rename Conversation
    // -------------------------------------------------------------------------
    const handleRenameConversation = async (convId, newTitle) => {
        if (!selectedDatasetId || !convId || !newTitle?.trim()) return;
        const cleanTitle = newTitle.trim();
        try {
            const res = await renameChatConversation(selectedDatasetId, convId, cleanTitle);
            const savedTitle = res?.data?.title || cleanTitle;
            setConversations((prev) =>
                prev.map((c) => (String(c.id) === String(convId) ? { ...c, title: savedTitle, updated_at: res?.data?.updated_at || new Date().toISOString() } : c))
            );
            if (String(selectedConversationId) === String(convId)) {
                setCurrentConversation((prev) => (prev ? { ...prev, title: savedTitle } : prev));
            }
        } catch (err) {
            setError(err.response?.data?.detail || "Failed to rename conversation.");
        }
    };

    // -------------------------------------------------------------------------
    // 6. Send Message / Ask Question (deduplicated & race-safe)
    // -------------------------------------------------------------------------
    const handleSendMessage = async (questionText) => {
        const cleanQ = (questionText || "").trim();
        if (!selectedDatasetId || !cleanQ || sendingRef.current || sending) return;

        sendingRef.current = true;
        const targetDsId = selectedDatasetId;
        const reqStartMs = Date.now();
        setError(null);
        setLastFailedQuestion("");
        setLastAskedQuery(cleanQ);
        setSending(true);

        // Optimistically show user message
        const optimisticUserMsg = {
            id: `temp-${Date.now()}`,
            role: "user",
            content: cleanQ,
            created_at: new Date().toISOString()
        };
        setMessages((prev) => [...prev, optimisticUserMsg]);

        try {
            let activeConvId = selectedConversationId;

            // If no conversation currently selected, create one without wiping optimistic messages
            if (!activeConvId) {
                const createRes = await createChatConversation(
                    targetDsId,
                    cleanQ.slice(0, 35)
                );
                if (String(activeDatasetIdRef.current) !== String(targetDsId)) return;
                activeConvId = String(createRes.data.id);
                skipNextConvFetchRef.current = true;
                setConversations((prev) => [createRes.data, ...prev]);
                setSelectedConversationId(activeConvId);
                setCurrentConversation(createRes.data);
            }

            // Post message to backend
            const res = await sendChatMessage(targetDsId, activeConvId, cleanQ);
            if (String(activeDatasetIdRef.current) !== String(targetDsId)) return;
            const data = res?.data;
            if (!data || !data.assistant_message || !String(data.assistant_message).trim()) {
                throw new Error("Received an empty response from analytics assistant.");
            }

            // Format as Assistant message for stream
            const elapsedSec = Math.max(0.3, Number(((Date.now() - reqStartMs) / 1000).toFixed(1)));
            const assistantMsg = {
                id: `resp-${Date.now()}`,
                role: "assistant",
                content: data.assistant_message,
                queryText: cleanQ,
                animateStream: true,
                thinkingDurationSec: elapsedSec,
                intent: data.intent || data.query_plan?.intent,
                query_plan: data.query_plan,
                execution_result: data.execution_result,
                suggested_questions: data.suggested_questions || data.query_plan?.suggested_questions,
                created_at: data.timestamp || new Date().toISOString()
            };

            setMessages((prev) => [...prev, assistantMsg]);

            // Sync auto-generated conversation title live in both sidebar and header
            if (data.conversation_title) {
                setConversations((prev) =>
                    prev.map((c) =>
                        String(c.id) === String(activeConvId)
                            ? {
                                  ...c,
                                  title: data.conversation_title,
                                  message_count: (c.message_count || 0) + 2,
                                  updated_at: data.timestamp || new Date().toISOString()
                              }
                            : c
                    )
                );
                setCurrentConversation((prev) =>
                    prev ? { ...prev, title: data.conversation_title } : prev
                );
            }

            // Update active analytical result in right panel & auto-open visualization
            const isNonAnalytical =
                data.intent === "greeting" ||
                data.intent === "platform_help" ||
                data.intent === "general_conversation" ||
                data.intent === "clarification" ||
                data.intent === "unsupported" ||
                data.query_plan?.intent === "greeting" ||
                data.query_plan?.intent === "platform_help" ||
                data.query_plan?.intent === "general_conversation" ||
                data.query_plan?.intent === "clarification" ||
                data.query_plan?.intent === "unsupported" ||
                data.query_plan?.operation === "clarification_needed" ||
                data.query_plan?.operation === "unsupported";

            const hasAnalytics = Boolean(
                !isNonAnalytical &&
                data.execution_result &&
                (!data.execution_result.is_empty ||
                    data.execution_result.summary_metric !== null ||
                    (data.execution_result.data_points && data.execution_result.data_points.length > 0))
            );

            if (hasAnalytics) {
                setActiveResult(data.execution_result);
                setActivePlan(data.query_plan);
                setActiveMsgId(assistantMsg.id);
                setAnalyticsOpen(true);
            } else {
                // Clear active analytical result when response is a clarification or non-analytical message
                setActiveResult(null);
                setActivePlan(null);
                setActiveMsgId(null);
            }

            // Refresh daily quota & provider usage immediately after each turn
            fetchAiStatus();
        } catch (err) {
            if (String(activeDatasetIdRef.current) === String(targetDsId)) {
                setError(err.response?.data?.detail || err.message || "Failed to generate answer. Please try again.");
                setLastFailedQuestion(cleanQ);
                setMessages((prev) => prev.filter((m) => m.id !== optimisticUserMsg.id));
            }
        } finally {
            sendingRef.current = false;
            setSending(false);
        }
    };

    const handleRetryLastMessage = () => {
        if (lastFailedQuestion && !sendingRef.current) {
            handleSendMessage(lastFailedQuestion);
        }
    };

    // Auto-dispatch deep-linked follow-up question from Explorations Insights into a fresh chat turn
    useEffect(() => {
        const clean = (initialQuestion || "").trim();
        if (!clean || !selectedDatasetId || sendingRef.current) return;
        onConsumeInitialQuestion?.();
        setSelectedConversationId("");
        setMessages([]);
        handleSendMessage(clean);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [initialQuestion, selectedDatasetId]);

    // Handle user clicking "View Visualization in Analytics Panel"
    const handleSelectAnalyticalResult = (result, plan, msgId) => {
        setActiveResult(result);
        setActivePlan(plan);
        setActiveMsgId(msgId);
        setAnalyticsOpen(true);
    };

    return (
        <div
            className={
                embedded
                    ? "flex flex-1 h-full min-h-0 w-full bg-white dark:bg-[#08090B] text-neutral-900 dark:text-[#F7F8FA] overflow-hidden font-sans"
                    : "flex h-full h-screen h-[100dvh] w-full bg-white dark:bg-[#08090B] text-neutral-900 dark:text-[#F7F8FA] overflow-hidden font-sans"
            }
        >
            {/* 1. Left Threads & Context Rail */}
            <ChatSidebar
                conversations={conversations}
                selectedId={selectedConversationId}
                onSelectConversation={(id) => setSelectedConversationId(String(id))}
                onCreateConversation={handleCreateConversation}
                onRenameConversation={handleRenameConversation}
                onDeleteConversation={handleDeleteConversation}
                datasets={datasets}
                selectedDatasetId={selectedDatasetId}
                onSelectDataset={onSelectDataset}
                onNavigateExplorations={onNavigateExplorations}
                onOpenUpload={onOpenUpload}
                isCollapsed={sidebarCollapsed}
                onToggleCollapse={() => setSidebarCollapsed(!sidebarCollapsed)}
                loading={loadingConversations}
                embedded={embedded}
            />

            {/* Main Area: Context Header + Split Panels */}
            <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden">
                {/* 2. Top Context Bar */}
                <ChatHeader
                    datasetName={activeDataset?.original_filename || activeDataset?.name || "Dataset"}
                    datasetMetadata={{
                        rowCount: activeDataset?.row_count,
                        colCount: activeDataset?.column_count,
                        fileType: activeDataset?.file_type
                    }}
                    conversationTitle={currentConversation?.title}
                    onBackToDashboard={onBackToDashboard}
                    onToggleAnalytics={() => setAnalyticsOpen(!analyticsOpen)}
                    analyticsOpen={analyticsOpen}
                    hasAnalyticsResult={Boolean(activeResult)}
                    embedded={embedded}
                />

                {/* 3. Central & Right Split Workspace */}
                <div className="flex-1 flex min-h-0 overflow-hidden">
                    {/* Center: Conversation Stream & Composer */}
                    <ChatMessagesPanel
                        messages={messages}
                        suggestions={suggestions}
                        onSendMessage={handleSendMessage}
                        sending={sending || loadingMessages}
                        activePendingQuery={lastAskedQuery}
                        error={error}
                        onRetry={lastFailedQuestion ? handleRetryLastMessage : null}
                        onSelectAnalyticalResult={handleSelectAnalyticalResult}
                        activeMsgId={activeMsgId}
                        user={user}
                        selectedModel={selectedModel}
                        onSelectModel={setSelectedModel}
                        isPremiumUser={isPremiumUser}
                        aiStatus={aiStatus}
                        onRefreshModels={fetchAiStatus}
                        datasetName={activeDataset?.original_filename || activeDataset?.name || ""}
                        datasetColumns={datasetProfile?.columns || []}
                        datasetMetadata={{
                            rowCount: activeDataset?.row_count,
                            colCount: activeDataset?.column_count,
                            fileType: activeDataset?.file_type
                        }}
                        onOpenUpload={onOpenUpload}
                    />

                    {/* 4. Right: Analytical Visualizations Panel */}
                    <AnalyticsPanel
                        result={activeResult}
                        plan={activePlan}
                        activeMsgId={activeMsgId}
                        activeMsg={messages.find((m) => m.id === activeMsgId)}
                        onClose={() => setAnalyticsOpen(false)}
                        isOpen={analyticsOpen}
                        onAskQuestion={handleSendMessage}
                        sending={sending || loadingMessages}
                    />
                </div>
            </div>
        </div>
    );
}

import React, { useEffect, useMemo, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
import { getScenario, streamResponse } from "../data/mock-stream.mjs";
import linearModelsLecture from "../data/lectures/lecture-01-linear-models.json";
import gradientDescentLecture from "../data/lectures/lecture-02-gradient-descent.json";
import regularizationLecture from "../data/lectures/lecture-03-regularization.json";

// Demo scenario selection maps the student's typed question to a canned
// scenario ID. This is only for the local mock stream and makes the
// response behavior reproducible for the demo.
//
// Mapping rules:
// - "code" => code
// - "table" => table
// - "math" => math
// - "slow" => slow
// - "error" or "fail" => error-midstream
// - "don't know", "dont know", or "unsure" => refusal
// - otherwise alternate between plain and long
const DEMO_SCENARIO_MAPPING = [
  {
    keywords: ["code", "gradient descent", "implement", "implementation"],
    id: "code",
  },
  { keywords: ["table"], id: "table" },
  { keywords: ["math"], id: "math" },
  { keywords: ["slow"], id: "slow" },
  { keywords: ["error", "fail"], id: "error-midstream" },
  { keywords: ["don't know", "dont know", "unsure"], id: "refusal" },
];

const STATUS_COMPLETE = "complete";
const STATUS_STREAMING = "streaming";
const STATUS_STOPPED = "stopped";
const STATUS_FAILED = "failed";

function chooseScenarioId(prompt, alternateLong = false) {
  const normalized = prompt.toLowerCase();

  for (const mapping of DEMO_SCENARIO_MAPPING) {
    if (mapping.keywords.some((keyword) => normalized.includes(keyword))) {
      return mapping.id;
    }
  }

  return alternateLong ? "long" : "plain";
}

function formatTime(timestamp) {
  return new Date(timestamp).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  });
}

const LECTURES = [
  linearModelsLecture,
  gradientDescentLecture,
  regularizationLecture,
];

const LECTURE_CANONICAL = new Map(
  LECTURES.map((lecture) => [
    `Week ${lecture.week} — ${lecture.title}`,
    lecture,
  ]),
);

function getLectureForCitation(lectureText) {
  if (!lectureText || typeof lectureText !== "string") {
    return undefined;
  }

  const normalized = lectureText.trim();
  if (LECTURE_CANONICAL.has(normalized)) {
    return LECTURE_CANONICAL.get(normalized);
  }

  const parts = normalized.split("—").map((part) => part.trim());
  if (parts.length === 2) {
    const weekMatch = parts[0].match(/^Week\s+(\d+)$/i);
    if (weekMatch) {
      const week = Number(weekMatch[1]);
      const title = parts[1];
      return LECTURES.find(
        (lecture) => lecture.week === week && lecture.title === title,
      );
    }
  }

  return LECTURES.find(
    (lecture) => `Week ${lecture.week} — ${lecture.title}` === normalized,
  );
}

function getSlideFromCitation(citation) {
  const lecture = getLectureForCitation(citation?.lecture);
  if (!lecture || citation?.slide == null) {
    return undefined;
  }

  const slideNumber = Number(citation.slide);
  if (!Number.isFinite(slideNumber)) {
    return undefined;
  }

  return lecture.slides.find((slide) => slide.slide_number === slideNumber);
}

function ChatView({ conversation }) {
  const [messages, setMessages] = useState(() =>
    (conversation?.messages || []).map((message) => ({
      ...message,
      status: STATUS_COMPLETE,
    })),
  );
  const [draft, setDraft] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [selectedScenarioId, setSelectedScenarioId] = useState(null);
  const [activeCitation, setActiveCitation] = useState(null);
  const controllerRef = useRef(null);
  const alternateLongRef = useRef(false);

  useEffect(() => {
    setMessages(
      (conversation?.messages || []).map((message) => ({
        ...message,
        status: STATUS_COMPLETE,
      })),
    );
    controllerRef.current?.abort();
    setStreaming(false);
  }, [conversation]);

  useEffect(() => {
    return () => {
      controllerRef.current?.abort();
    };
  }, []);

  const activeStreamingMessage = useMemo(
    () => messages.find((message) => message.status === STATUS_STREAMING),
    [messages],
  );

  const activeTutorMessage = useMemo(
    () =>
      messages
        .slice()
        .reverse()
        .find((message) => message.role === "assistant"),
    [messages],
  );

  const handleOpenCitation = (citation) => {
    const lecture = getLectureForCitation(citation?.lecture);
    const slide = getSlideFromCitation(citation);
    setActiveCitation({ citation, lecture, slide });
  };

  const handleCloseCitation = () => {
    setActiveCitation(null);
  };

  const renderSlideFormulas = (formulas) => {
    if (!formulas || formulas.length === 0) {
      return null;
    }

    return (
      <div className="slide-section">
        <h3>Formulas</h3>
        <ReactMarkdown
          remarkPlugins={[remarkMath]}
          rehypePlugins={[rehypeKatex]}
          components={{
            p({ node, ...props }) {
              return <p {...props} className="slide-formula" />;
            },
          }}
        >{formulas.map((formula) => `$$${formula}$$`).join("\n\n")}</ReactMarkdown>
      </div>
    );
  };

  const handleCancel = () => {
    if (!streaming) return;
    controllerRef.current?.abort();
    setStreaming(false);
    setMessages((prev) =>
      prev.map((message) =>
        message.status === STATUS_STREAMING
          ? { ...message, status: STATUS_STOPPED }
          : message,
      ),
    );
  };

  const startStream = async (userMessage, prompt) => {
    const scenarioId = chooseScenarioId(prompt, alternateLongRef.current);
    alternateLongRef.current = !alternateLongRef.current;
    setSelectedScenarioId(scenarioId);
    const scenario = getScenario(scenarioId);

    const userId = `msg-${Date.now()}-user`;
    const tutorId = `msg-${Date.now()}-tutor`;
    const createdAt = new Date().toISOString();

    const newUserMessage = {
      id: userId,
      role: "user",
      content: userMessage,
      created_at: createdAt,
      status: STATUS_COMPLETE,
    };

    const newTutorMessage = {
      id: tutorId,
      role: "assistant",
      content: "",
      created_at: createdAt,
      citations: scenario.citations || [],
      status: STATUS_STREAMING,
      userPrompt: prompt,
      scenarioId,
    };

    setMessages((prev) => [...prev, newUserMessage, newTutorMessage]);
    setDraft("");
    setStreaming(true);

    const controller = new AbortController();
    controllerRef.current = controller;

    try {
      for await (const chunk of streamResponse(scenarioId, {
        signal: controller.signal,
      })) {
        setMessages((prev) =>
          prev.map((message) =>
            message.id === tutorId
              ? { ...message, content: message.content + chunk }
              : message,
          ),
        );
      }

      setMessages((prev) =>
        prev.map((message) =>
          message.id === tutorId
            ? { ...message, status: STATUS_COMPLETE }
            : message,
        ),
      );
    } catch (error) {
      if (!controller.signal.aborted) {
        setMessages((prev) =>
          prev.map((message) =>
            message.id === tutorId
              ? {
                  ...message,
                  status: STATUS_FAILED,
                  errorMessage: error.message,
                }
              : message,
          ),
        );
      }
    } finally {
      controllerRef.current = null;
      setStreaming(false);
    }
  };

  const handleSend = () => {
    const trimmed = draft.trim();
    if (!trimmed || streaming) return;
    startStream(trimmed, trimmed);
  };

  const handleRetry = (message) => {
    if (streaming) return;
    startStream(message.userPrompt || "", message.userPrompt || "");
  };

  const activeStreaming = activeStreamingMessage !== undefined;
  const showEmptyState = messages.length === 0;

  return (
    <section className="chat-view">
      <div className="message-list">
        {showEmptyState ? (
          <div className="empty-card empty-chat-card">
            <p className="empty-label">No questions yet</p>
            <h2>Ask your tutor anything about the course.</h2>
            <p>
              Start with a concrete concept or problem statement from the
              material, and the tutor will respond with explanations, formulas,
              or examples.
            </p>
            <div className="empty-hint">
              Try a question like <span>"How does gradient descent work?"</span>
            </div>
          </div>
        ) : null}

        {messages.map((message) => {
          const isStudent = message.role === "user";
          const wrapperClass = isStudent
            ? "message-row student"
            : "message-row tutor";
          const isPending = message.status === STATUS_STREAMING;
          const isStopped = message.status === STATUS_STOPPED;
          const isFailed = message.status === STATUS_FAILED;

          return (
            <article key={message.id} className={wrapperClass}>
              <div className="message-meta">
                <span className="message-role">
                  {isStudent ? "Student" : "Tutor"}
                </span>
                <span className="message-time">
                  {formatTime(message.created_at)}
                </span>
              </div>

              <div className="message-card">
                <div className="markdown-body">
                  {isPending ? (
                    <div className="streaming-preview" aria-live="polite">
                      {message.content.length > 0 ? (
                        <pre>{message.content}</pre>
                      ) : (
                        <div className="streaming-wait">
                          <span className="streaming-dot" />
                          Tutor is thinking...
                        </div>
                      )}
                    </div>
                  ) : (
                    <ReactMarkdown
                      remarkPlugins={[remarkGfm, remarkMath]}
                      rehypePlugins={[rehypeKatex]}
                      components={{
                        code({ node, inline, className, children, ...props }) {
                          return inline ? (
                            <code className="inline-code" {...props}>
                              {children}
                            </code>
                          ) : (
                            <pre {...props}>
                              <code>{children}</code>
                            </pre>
                          );
                        },
                        table({ node, ...props }) {
                          return (
                            <div className="markdown-table-wrap">
                              <table {...props} />
                            </div>
                          );
                        },
                      }}
                    >
                      {message.content}
                    </ReactMarkdown>
                  )}
                </div>

                {(isStopped || isFailed) && (
                  <div className="message-status-row">
                    {isStopped ? (
                      <span className="message-status-text">
                        Response stopped by the student.
                      </span>
                    ) : (
                      <>
                        <span className="message-status-text">
                          Something went wrong — this answer did not finish
                          loading.
                        </span>
                        <button
                          type="button"
                          className="retry-button"
                          onClick={() => handleRetry(message)}
                          disabled={streaming}
                        >
                          Retry
                        </button>
                      </>
                    )}
                  </div>
                )}
              </div>

              {message.citations && message.citations.length > 0 ? (
                <div
                  className="message-citations"
                  aria-label="Message citations"
                >
                  {message.citations.map((citation, index) => (
                    <button
                      key={`${citation.lecture}-${citation.slide}-${index}`}
                      type="button"
                      className="citation-chip citation-chip-button"
                      onClick={() => handleOpenCitation(citation)}
                      aria-label={`Open lecture slide citation ${citation.lecture}, slide ${citation.slide}`}
                    >
                      {citation.lecture}, slide {citation.slide}
                    </button>
                  ))}
                </div>
              ) : null}
            </article>
          );
        })}
      </div>

      <div className="chat-input-row">
        <label htmlFor="chat-input" className="sr-only">
          Ask the tutor a question
        </label>
        <textarea
          id="chat-input"
          className="chat-input"
          placeholder="Type a question about the course..."
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          rows={2}
          disabled={streaming}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.shiftKey) {
              event.preventDefault();
              handleSend();
            }
          }}
        />
        <div className="chat-actions">
          <button
            type="button"
            className="send-button"
            onClick={handleSend}
            disabled={!draft.trim() || streaming}
          >
            Send
          </button>
          {streaming ? (
            <button
              type="button"
              className="cancel-button"
              onClick={handleCancel}
            >
              Stop
            </button>
          ) : null}
        </div>
      </div>
      {selectedScenarioId ? (
        <div className="scenario-debug">
          Selected scenario: {selectedScenarioId}
        </div>
      ) : null}

      {activeCitation ? (
        <div
          className="slide-drawer-overlay"
          role="dialog"
          aria-modal="true"
          aria-label="Lecture slide citation"
          onClick={handleCloseCitation}
        >
          <div
            className="slide-drawer"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="slide-drawer-header">
              <div>
                <p className="slide-drawer-context">
                  {activeCitation.lecture || "Lecture citation"}
                </p>
                <p className="slide-drawer-subtitle">
                  Slide {activeCitation.citation?.slide}
                </p>
              </div>
              <button
                type="button"
                className="slide-drawer-close"
                onClick={handleCloseCitation}
                aria-label="Close slide citation drawer"
              >
                ×
              </button>
            </div>

            {activeCitation.slide ? (
              <>
                <h2 className="slide-title">{activeCitation.slide.title}</h2>
                <p className="slide-meta">
                  Week {activeCitation.lecture.week} — {activeCitation.lecture.title}
                </p>
                {activeCitation.slide.bullets && activeCitation.slide.bullets.length > 0 ? (
                  <div className="slide-section">
                    <h3>Key points</h3>
                    <ul>
                      {activeCitation.slide.bullets.map((bullet, bulletIndex) => (
                        <li key={bulletIndex}>{bullet}</li>
                      ))}
                    </ul>
                  </div>
                ) : null}
                {activeCitation.slide.figure?.description ? (
                  <div className="slide-section">
                    <h3>Figure</h3>
                    <p>{activeCitation.slide.figure.description}</p>
                  </div>
                ) : null}
                {renderSlideFormulas(activeCitation.slide.formulas)}
                {activeCitation.slide.notes ? (
                  <div className="slide-notes">
                    <h3>Instructor notes</h3>
                    <p>{activeCitation.slide.notes}</p>
                  </div>
                ) : null}
              </>
            ) : (
              <div className="slide-missing">
                <p>Unable to load the referenced slide. The citation is invalid or the lecture data is missing.</p>
              </div>
            )}
          </div>
        </div>
      ) : null}
    </section>
  );
}

export default ChatView;

import React from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";

export default function ChatView({ conversation }) {
  const messages = conversation?.messages || [];

  if (messages.length === 0) {
    return (
      <section className="chat-empty-state">
        <div className="empty-card">
          <p className="empty-label">No questions yet</p>
          <h2>Ask your tutor anything about the course.</h2>
          <p>
            Start with a concrete concept or problem statement from the
            material, and the tutor will respond with explanations, formulas, or
            examples.
          </p>
          <div className="empty-hint">
            Try a question like <span>"How does gradient descent work?"</span>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="chat-view">
      <div className="message-list">
        {messages.map((message) => {
          const isStudent = message.role === "user";
          const wrapperClass = isStudent
            ? "message-row student"
            : "message-row tutor";

          return (
            <article key={message.id} className={wrapperClass}>
              <div className="message-meta">
                <span className="message-role">
                  {isStudent ? "Student" : "Tutor"}
                </span>
                <span className="message-time">
                  {new Date(message.created_at).toLocaleTimeString([], {
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </span>
              </div>
              <div className="message-card">
                <div className="markdown-body">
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
                </div>
              </div>
              {message.citations && message.citations.length > 0 ? (
                <div
                  className="message-citations"
                  aria-label="Message citations"
                >
                  {message.citations.map((citation, index) => (
                    <span
                      key={`${citation.lecture}-${citation.slide}-${index}`}
                      className="citation-chip"
                    >
                      {citation.lecture}, slide {citation.slide}
                    </span>
                  ))}
                </div>
              ) : null}
            </article>
          );
        })}
      </div>
    </section>
  );
}

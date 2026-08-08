import React, { useState } from "react";
import conversationData from "../data/conversation.json";
import emptyConversationData from "../data/conversation-empty.json";
import ChatView from "../components/ChatView.jsx";

const OPTIONS = [
  { id: "populated", label: "Populated Chat", data: conversationData },
  { id: "empty", label: "Empty Chat", data: emptyConversationData },
];

export default function ConversationSwitcher() {
  const [selectedId, setSelectedId] = useState("populated");
  const selected = OPTIONS.find((option) => option.id === selectedId);

  return (
    <div className="conversation-shell">
      <div className="switcher-row">
        {OPTIONS.map((option) => (
          <button
            key={option.id}
            className={
              option.id === selectedId
                ? "switcher-button active"
                : "switcher-button"
            }
            type="button"
            onClick={() => setSelectedId(option.id)}
          >
            {option.label}
          </button>
        ))}
      </div>
      <ChatView conversation={selected.data} />
    </div>
  );
}

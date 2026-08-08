import React from "react";
import "./styles/App.css";
import ConversationSwitcher from "./features/ConversationSwitcher.jsx";

function App() {
  return (
    <div className="app-shell">
      <header className="app-header">
        <div>
          <p className="eyebrow">AI course tutor</p>
          <h1>Chat with the tutor</h1>
          <p className="app-copy">
            Browse the completed conversation or inspect an empty student
            session. The tutor messages render markdown, code blocks, tables,
            and LaTeX.
          </p>
        </div>
      </header>
      <ConversationSwitcher />
    </div>
  );
}

export default App;

import React from 'react'
import './styles/App.css'

function App() {
  return (
    <div className="app-shell">
      <main className="hero-card">
        <h1>AI Course Tutor</h1>
        <p>
          A frontend-only scaffold for a chat-based course tutor. The mock data is loaded
          locally, and markdown/math rendering is installed for later content.
        </p>
        <section className="next-steps">
          <h2>Ready for Day 2</h2>
          <ul>
            <li>Streamed mock responses from <code>src/data/mock-stream.mjs</code></li>
            <li>Markdown with tables and LaTeX support</li>
            <li>Citation-driven lecture slides ready to appear in a drawer</li>
          </ul>
        </section>
      </main>
    </div>
  )
}

export default App

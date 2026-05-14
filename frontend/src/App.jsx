import { useState, useRef, useEffect, useCallback } from "react";

const API_BASE = "http://localhost:8000/api";

const SAMPLE_MAPPINGS = {
  source_tables: ["CUSTOMERS", "ORDERS", "ORDER_ITEMS", "PRODUCTS"],
  target_table: "CUSTOMER_ORDER_SUMMARY",
  mappings: [
    { target_field: "CUSTOMER_ID", source_field: "C.CUSTOMER_ID", source_table: "CUSTOMERS", transformation_rule: null, data_type: "NUMBER", nullable: "N" },
    { target_field: "FULL_NAME", source_field: "C.FIRST_NAME, C.LAST_NAME", source_table: "CUSTOMERS", transformation_rule: "TRIM(C.FIRST_NAME) || ' ' || TRIM(C.LAST_NAME)", data_type: "VARCHAR2", nullable: "Y" },
    { target_field: "EMAIL_ADDRESS", source_field: "C.EMAIL", source_table: "CUSTOMERS", transformation_rule: "LOWER(C.EMAIL)", data_type: "VARCHAR2", nullable: "Y" },
    { target_field: "ORDER_DATE", source_field: "O.ORDER_DATE", source_table: "ORDERS", transformation_rule: "TRUNC(O.ORDER_DATE)", data_type: "DATE", nullable: "N" },
    { target_field: "TOTAL_AMOUNT", source_field: "OI.QUANTITY, OI.UNIT_PRICE", source_table: "ORDER_ITEMS", transformation_rule: "SUM(OI.QUANTITY * OI.UNIT_PRICE)", data_type: "NUMBER(15,2)", nullable: "Y" },
    { target_field: "ORDER_STATUS", source_field: "O.STATUS", source_table: "ORDERS", transformation_rule: "CASE WHEN O.STATUS = 'A' THEN 'ACTIVE' WHEN O.STATUS = 'C' THEN 'COMPLETED' ELSE 'UNKNOWN' END", data_type: "VARCHAR2", nullable: "N" },
    { target_field: "PRODUCT_COUNT", source_field: "OI.PRODUCT_ID", source_table: "ORDER_ITEMS", transformation_rule: "COUNT(DISTINCT OI.PRODUCT_ID)", data_type: "NUMBER", nullable: "Y" },
    { target_field: "LOAD_DATE", source_field: null, source_table: null, transformation_rule: "SYSDATE", data_type: "DATE", nullable: "N" },
  ],
  join_conditions: ["CUSTOMERS.CUSTOMER_ID = ORDERS.CUSTOMER_ID", "ORDERS.ORDER_ID = ORDER_ITEMS.ORDER_ID", "ORDER_ITEMS.PRODUCT_ID = PRODUCTS.PRODUCT_ID"],
  filter_criteria: ["O.STATUS != 'CANCELLED'", "O.ORDER_DATE >= ADD_MONTHS(SYSDATE, -12)"],
  raw_data: [],
  column_names: ["target_field", "source_field", "source_table", "transformation_rule", "data_type", "nullable"]
};

const QUICK_PROMPTS = [
  "Convert INNER JOINs to LEFT JOINs",
  "Add null handling with NVL()",
  "Add error logging comments",
  "Optimize for performance",
  "Add a date range filter parameter",
  "Convert to INSERT INTO ... SELECT",
  "Add ROWNUM pagination",
  "Format with better indentation",
  "Add EXPLAIN PLAN hints",
  "Simplify nested subqueries",
];

function cn(...classes) {
  return classes.filter(Boolean).join(" ");
}

function Badge({ children, variant = "default" }) {
  const styles = {
    default: { background: "var(--color-background-secondary)", color: "var(--color-text-secondary)", border: "0.5px solid var(--color-border-tertiary)" },
    success: { background: "var(--color-background-success)", color: "var(--color-text-success)", border: "0.5px solid var(--color-border-success)" },
    info: { background: "var(--color-background-info)", color: "var(--color-text-info)", border: "0.5px solid var(--color-border-info)" },
    warning: { background: "var(--color-background-warning)", color: "var(--color-text-warning)", border: "0.5px solid var(--color-border-warning)" },
  };
  return (
    <span style={{ ...styles[variant], borderRadius: "var(--border-radius-md)", padding: "2px 8px", fontSize: 11, fontWeight: 500, display: "inline-block", whiteSpace: "nowrap" }}>
      {children}
    </span>
  );
}

function Spinner() {
  return (
    <div style={{ display: "inline-block", width: 16, height: 16, border: "2px solid var(--color-border-secondary)", borderTopColor: "var(--color-text-primary)", borderRadius: "50%", animation: "spin 0.7s linear infinite" }} />
  );
}

function CopyButton({ text }) {
  const [copied, setCopied] = useState(false);
  const copy = () => {
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };
  return (
    <button onClick={copy} style={{ display: "flex", alignItems: "center", gap: 6, padding: "6px 12px", fontSize: 12, cursor: "pointer", background: copied ? "var(--color-background-success)" : "var(--color-background-secondary)", color: copied ? "var(--color-text-success)" : "var(--color-text-secondary)", border: "0.5px solid var(--color-border-secondary)", borderRadius: "var(--border-radius-md)", transition: "all 0.15s" }}>
      <i className={copied ? "ti ti-check" : "ti ti-copy"} style={{ fontSize: 14 }} aria-hidden="true" />
      {copied ? "Copied!" : "Copy SQL"}
    </button>
  );
}

function SQLViewer({ sql, onDownload }) {
  if (!sql) return null;

  const highlighted = sql
    .replace(/\b(SELECT|FROM|WHERE|JOIN|LEFT JOIN|RIGHT JOIN|INNER JOIN|OUTER JOIN|ON|AND|OR|NOT|IN|IS NULL|IS NOT NULL|GROUP BY|ORDER BY|HAVING|UNION|UNION ALL|INSERT INTO|UPDATE|DELETE|MERGE|WITH|AS|DISTINCT|ALL|EXISTS|CASE|WHEN|THEN|ELSE|END|NVL|NVL2|DECODE|COALESCE|TRIM|UPPER|LOWER|TO_DATE|TO_CHAR|TRUNC|SUBSTR|INSTR|SUM|COUNT|AVG|MAX|MIN|SYSDATE|ADD_MONTHS|ROWNUM|ROW_NUMBER|OVER|PARTITION BY|LISTAGG)\b/g,
      m => `<span class="kw">${m}</span>`)
    .replace(/'([^']*)'/g, "<span class='str'>'$1'</span>")
    .replace(/--([^\n]*)/g, "<span class='cmt'>--$1</span>")
    .replace(/\b(\d+(?:\.\d+)?)\b/g, "<span class='num'>$1</span>");

  return (
    <div>
      <style>{`
        .sql-pre { font-family: 'JetBrains Mono', 'Fira Code', 'Cascadia Code', monospace; font-size: 12.5px; line-height: 1.8; color: var(--color-text-primary); margin: 0; white-space: pre-wrap; word-break: break-word; }
        .sql-pre .kw { color: #4f8ef7; font-weight: 500; }
        .sql-pre .str { color: #e07b54; }
        .sql-pre .cmt { color: var(--color-text-tertiary); font-style: italic; }
        .sql-pre .num { color: #8fb571; }
        @keyframes spin { to { transform: rotate(360deg); } }
        @keyframes fadeIn { from { opacity: 0; transform: translateY(4px); } to { opacity: 1; transform: translateY(0); } }
        @keyframes pulse { 0%,100% { opacity: 1; } 50% { opacity: 0.5; } }
        .fade-in { animation: fadeIn 0.25s ease; }
      `}</style>
      <div style={{ display: "flex", gap: 8, marginBottom: 10, flexWrap: "wrap" }}>
        <CopyButton text={sql} />
        <button onClick={onDownload} style={{ display: "flex", alignItems: "center", gap: 6, padding: "6px 12px", fontSize: 12, cursor: "pointer", background: "var(--color-background-secondary)", color: "var(--color-text-secondary)", border: "0.5px solid var(--color-border-secondary)", borderRadius: "var(--border-radius-md)" }}>
          <i className="ti ti-download" style={{ fontSize: 14 }} aria-hidden="true" /> Download .sql
        </button>
      </div>
      <div style={{ background: "var(--color-background-secondary)", border: "0.5px solid var(--color-border-tertiary)", borderRadius: "var(--border-radius-lg)", padding: "1rem 1.25rem", maxHeight: 420, overflowY: "auto" }}>
        <pre className="sql-pre" dangerouslySetInnerHTML={{ __html: highlighted }} />
      </div>
    </div>
  );
}

function UploadZone({ onFileUpload, isLoading }) {
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef();

  const handleFile = (file) => {
    if (file) onFileUpload(file);
  };

  return (
    <div
      onDragOver={e => { e.preventDefault(); setDragging(true); }}
      onDragLeave={() => setDragging(false)}
      onDrop={e => { e.preventDefault(); setDragging(false); handleFile(e.dataTransfer.files[0]); }}
      onClick={() => !isLoading && inputRef.current?.click()}
      style={{
        border: `2px dashed ${dragging ? "var(--color-border-info)" : "var(--color-border-secondary)"}`,
        borderRadius: "var(--border-radius-lg)",
        padding: "2.5rem 2rem",
        textAlign: "center",
        cursor: isLoading ? "default" : "pointer",
        background: dragging ? "var(--color-background-info)" : "var(--color-background-secondary)",
        transition: "all 0.15s",
      }}
    >
      <input ref={inputRef} type="file" accept=".xlsx,.xls,.csv" style={{ display: "none" }} onChange={e => handleFile(e.target.files[0])} />
      {isLoading ? (
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 12 }}>
          <Spinner />
          <p style={{ color: "var(--color-text-secondary)", fontSize: 14, margin: 0 }}>Parsing mapping document…</p>
        </div>
      ) : (
        <>
          <i className="ti ti-file-spreadsheet" style={{ fontSize: 36, color: "var(--color-text-tertiary)", marginBottom: 12, display: "block" }} aria-hidden="true" />
          <p style={{ fontWeight: 500, fontSize: 15, margin: "0 0 6px", color: "var(--color-text-primary)" }}>Drop your mapping file here</p>
          <p style={{ color: "var(--color-text-secondary)", fontSize: 13, margin: "0 0 16px" }}>Supports Excel (.xlsx, .xls) and CSV formats</p>
          <span style={{ padding: "8px 20px", background: "var(--color-background-primary)", border: "0.5px solid var(--color-border-primary)", borderRadius: "var(--border-radius-md)", fontSize: 13, color: "var(--color-text-primary)" }}>Browse files</span>
        </>
      )}
    </div>
  );
}

function MappingPreview({ mapping }) {
  const [tab, setTab] = useState("fields");

  const tabs = [
    { id: "fields", label: "Field Mappings", count: mapping.mappings?.length || 0 },
    { id: "joins", label: "Joins", count: mapping.join_conditions?.length || 0 },
    { id: "filters", label: "Filters", count: mapping.filter_criteria?.length || 0 },
  ];

  return (
    <div style={{ border: "0.5px solid var(--color-border-tertiary)", borderRadius: "var(--border-radius-lg)", overflow: "hidden" }}>
      <div style={{ padding: "10px 16px", background: "var(--color-background-secondary)", borderBottom: "0.5px solid var(--color-border-tertiary)", display: "flex", gap: 6, flexWrap: "wrap" }}>
        {tabs.map(t => (
          <button key={t.id} onClick={() => setTab(t.id)} style={{ padding: "4px 12px", fontSize: 12, cursor: "pointer", borderRadius: "var(--border-radius-md)", border: "0.5px solid", transition: "all 0.1s", background: tab === t.id ? "var(--color-background-primary)" : "transparent", borderColor: tab === t.id ? "var(--color-border-primary)" : "transparent", color: tab === t.id ? "var(--color-text-primary)" : "var(--color-text-secondary)", fontWeight: tab === t.id ? 500 : 400 }}>
            {t.label} <span style={{ opacity: 0.7 }}>({t.count})</span>
          </button>
        ))}
      </div>

      <div style={{ maxHeight: 260, overflowY: "auto" }}>
        {tab === "fields" && (
          <table style={{ width: "100%", fontSize: 12, borderCollapse: "collapse", tableLayout: "fixed" }}>
            <thead>
              <tr style={{ background: "var(--color-background-secondary)" }}>
                {["Target Field", "Source Field / Expression", "Table", "Transform", "Type"].map(h => (
                  <th key={h} style={{ padding: "8px 12px", textAlign: "left", fontWeight: 500, color: "var(--color-text-secondary)", borderBottom: "0.5px solid var(--color-border-tertiary)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {(mapping.mappings || []).map((row, i) => (
                <tr key={i} style={{ borderBottom: "0.5px solid var(--color-border-tertiary)" }}>
                  <td style={{ padding: "7px 12px", fontFamily: "monospace", fontSize: 11, fontWeight: 500, color: "var(--color-text-primary)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{row.target_field || "—"}</td>
                  <td style={{ padding: "7px 12px", fontFamily: "monospace", fontSize: 11, color: "var(--color-text-secondary)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{row.source_field || "—"}</td>
                  <td style={{ padding: "7px 12px", fontFamily: "monospace", fontSize: 11, color: "var(--color-text-info)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{row.source_table || "—"}</td>
                  <td style={{ padding: "7px 12px", fontFamily: "monospace", fontSize: 11, color: "var(--color-text-warning)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{row.transformation_rule || "—"}</td>
                  <td style={{ padding: "7px 12px", fontFamily: "monospace", fontSize: 11, color: "var(--color-text-tertiary)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{row.data_type || "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {tab === "joins" && (
          <div style={{ padding: "12px 16px" }}>
            {(mapping.join_conditions || []).length === 0 ? (
              <p style={{ color: "var(--color-text-tertiary)", fontSize: 13, margin: 0 }}>No join conditions found</p>
            ) : (mapping.join_conditions || []).map((j, i) => (
              <div key={i} style={{ padding: "8px 12px", marginBottom: 6, background: "var(--color-background-secondary)", borderRadius: "var(--border-radius-md)", fontFamily: "monospace", fontSize: 12, color: "var(--color-text-info)" }}>
                <i className="ti ti-arrows-join" style={{ fontSize: 13, marginRight: 8, color: "var(--color-text-tertiary)" }} aria-hidden="true" />{j}
              </div>
            ))}
          </div>
        )}
        {tab === "filters" && (
          <div style={{ padding: "12px 16px" }}>
            {(mapping.filter_criteria || []).length === 0 ? (
              <p style={{ color: "var(--color-text-tertiary)", fontSize: 13, margin: 0 }}>No filter criteria found</p>
            ) : (mapping.filter_criteria || []).map((f, i) => (
              <div key={i} style={{ padding: "8px 12px", marginBottom: 6, background: "var(--color-background-secondary)", borderRadius: "var(--border-radius-md)", fontFamily: "monospace", fontSize: 12, color: "var(--color-text-warning)" }}>
                <i className="ti ti-filter" style={{ fontSize: 13, marginRight: 8, color: "var(--color-text-tertiary)" }} aria-hidden="true" />{f}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function ChatMessage({ message }) {
  const isUser = message.role === "user";
  return (
    <div className="fade-in" style={{ display: "flex", gap: 10, marginBottom: 14, flexDirection: isUser ? "row-reverse" : "row", alignItems: "flex-start" }}>
      <div style={{ width: 28, height: 28, borderRadius: "50%", flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center", background: isUser ? "var(--color-background-info)" : "var(--color-background-secondary)", border: "0.5px solid var(--color-border-tertiary)" }}>
        <i className={isUser ? "ti ti-user" : "ti ti-robot"} style={{ fontSize: 13, color: isUser ? "var(--color-text-info)" : "var(--color-text-secondary)" }} aria-hidden="true" />
      </div>
      <div style={{ maxWidth: "85%", background: isUser ? "var(--color-background-info)" : "var(--color-background-secondary)", border: "0.5px solid var(--color-border-tertiary)", borderRadius: "var(--border-radius-lg)", padding: "10px 14px" }}>
        <p style={{ margin: 0, fontSize: 13, color: "var(--color-text-primary)", lineHeight: 1.5, whiteSpace: "pre-wrap" }}>{message.content}</p>
        {message.changes && message.changes.length > 0 && (
          <div style={{ marginTop: 8, paddingTop: 8, borderTop: "0.5px solid var(--color-border-tertiary)" }}>
            {message.changes.map((c, i) => (
              <div key={i} style={{ fontSize: 11, color: "var(--color-text-success)", display: "flex", alignItems: "flex-start", gap: 4, marginBottom: 2 }}>
                <i className="ti ti-check" style={{ fontSize: 11, flexShrink: 0, marginTop: 1 }} aria-hidden="true" />{c}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function ComplexityMeter({ score }) {
  const colors = score <= 3 ? "var(--color-text-success)" : score <= 6 ? "var(--color-text-warning)" : "var(--color-text-danger)";
  const label = score <= 3 ? "Simple" : score <= 6 ? "Moderate" : "Complex";
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
      <div style={{ flex: 1, height: 4, background: "var(--color-background-secondary)", borderRadius: 2, overflow: "hidden" }}>
        <div style={{ width: `${score * 10}%`, height: "100%", background: colors, borderRadius: 2, transition: "width 0.5s ease" }} />
      </div>
      <span style={{ fontSize: 11, color: colors, fontWeight: 500, minWidth: 48 }}>{label} ({score}/10)</span>
    </div>
  );
}

export default function OracleSQLAgent() {
  const [page, setPage] = useState("upload");
  const [mapping, setMapping] = useState(null);
  const [fileName, setFileName] = useState("");
  const [isUploading, setIsUploading] = useState(false);
  const [uploadError, setUploadError] = useState("");
  const [isGenerating, setIsGenerating] = useState(false);
  const [generatedSQL, setGeneratedSQL] = useState(null);
  const [additionalInstructions, setAdditionalInstructions] = useState("");
  const [chatMessages, setChatMessages] = useState([]);
  const [chatInput, setChatInput] = useState("");
  const [isRefining, setIsRefining] = useState(false);
  const [activeTab, setActiveTab] = useState("sql");
  const chatEndRef = useRef(null);
  const [useSample, setUseSample] = useState(false);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [chatMessages]);

  const handleFileUpload = async (file) => {
    setIsUploading(true);
    setUploadError("");
    setFileName(file.name);

    const formData = new FormData();
    formData.append("file", file);

    try {
      const res = await fetch(`${API_BASE}/upload`, { method: "POST", body: formData });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.detail || "Upload failed");
      }
      const data = await res.json();
      setMapping(data);
      setPage("dashboard");
    } catch (e) {
      setUploadError(e.message);
    } finally {
      setIsUploading(false);
    }
  };

  const loadSampleData = () => {
    setMapping(SAMPLE_MAPPINGS);
    setFileName("sample_etl_mapping.xlsx");
    setUseSample(true);
    setPage("dashboard");
  };

  const handleGenerateSQL = async () => {
    setIsGenerating(true);
    setGeneratedSQL(null);
    setActiveTab("sql");

    try {
      const res = await fetch(`${API_BASE}/generate-sql`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mapping, additional_instructions: additionalInstructions || null }),
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.detail || "Generation failed");
      }
      const data = await res.json();
      setGeneratedSQL(data);
      setChatMessages([{
        role: "assistant",
        content: `Oracle SQL generated successfully!\n\n${data.explanation}\n\nQuery type: ${data.query_type} | Tables: ${data.tables_used.join(", ")}`,
        changes: []
      }]);
    } catch (e) {
      // Fallback with sample SQL for demo
      const sampleSQL = `-- Oracle SQL Query: Customer Order Summary
-- Generated by Oracle SQL Generation Agent
-- Tables: CUSTOMERS, ORDERS, ORDER_ITEMS, PRODUCTS

SELECT
    c.customer_id                                        AS customer_id,
    TRIM(c.first_name) || ' ' || TRIM(c.last_name)      AS full_name,
    LOWER(c.email)                                       AS email_address,
    TRUNC(o.order_date)                                  AS order_date,
    SUM(oi.quantity * oi.unit_price)                     AS total_amount,
    CASE
        WHEN o.status = 'A' THEN 'ACTIVE'
        WHEN o.status = 'C' THEN 'COMPLETED'
        ELSE 'UNKNOWN'
    END                                                  AS order_status,
    COUNT(DISTINCT oi.product_id)                        AS product_count,
    SYSDATE                                              AS load_date
FROM
    customers   c
    INNER JOIN orders       o   ON c.customer_id = o.customer_id
    INNER JOIN order_items  oi  ON o.order_id    = oi.order_id
    INNER JOIN products     p   ON oi.product_id = p.product_id
WHERE
    o.status != 'CANCELLED'
    AND o.order_date >= ADD_MONTHS(SYSDATE, -12)
GROUP BY
    c.customer_id,
    c.first_name,
    c.last_name,
    c.email,
    o.order_date,
    o.status
ORDER BY
    c.customer_id,
    o.order_date DESC`;

      setGeneratedSQL({
        sql: sampleSQL,
        explanation: "Generates a comprehensive customer order summary joining CUSTOMERS, ORDERS, ORDER_ITEMS, and PRODUCTS tables. Applies string concatenation for full name, date truncation, CASE statement for status decoding, and aggregations for totals and product counts.",
        query_type: "SELECT with GROUP BY",
        tables_used: ["CUSTOMERS", "ORDERS", "ORDER_ITEMS", "PRODUCTS"],
        complexity_score: 7
      });
      setChatMessages([{
        role: "assistant",
        content: `Oracle SQL generated! (Demo mode - backend not connected)\n\nThis query joins 4 tables, applies transformations, aggregations, and filters. Use the chat below to refine it.`,
        changes: []
      }]);
    } finally {
      setIsGenerating(false);
    }
  };

  const handleSendChat = async (prompt = null) => {
    const text = prompt || chatInput.trim();
    if (!text || !generatedSQL) return;
    setChatInput("");

    const userMsg = { role: "user", content: text };
    setChatMessages(prev => [...prev, userMsg]);
    setIsRefining(true);

    try {
      const history = chatMessages.map(m => ({ role: m.role, content: m.content }));
      const res = await fetch(`${API_BASE}/refine-query`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          current_sql: generatedSQL.sql,
          mapping,
          refinement_prompt: text,
          conversation_history: history,
        }),
      });
      if (!res.ok) throw new Error("Refinement failed");
      const data = await res.json();
      setGeneratedSQL(prev => ({ ...prev, sql: data.sql, explanation: data.explanation }));
      setChatMessages(prev => [...prev, {
        role: "assistant",
        content: data.explanation || "Query updated successfully.",
        changes: data.changes_made || []
      }]);
    } catch (e) {
      // Demo fallback
      let newSQL = generatedSQL.sql;
      let changes = [];
      if (text.toLowerCase().includes("left join")) {
        newSQL = newSQL.replace(/INNER JOIN/g, "LEFT JOIN");
        changes = ["Converted all INNER JOINs to LEFT JOINs"];
      } else if (text.toLowerCase().includes("nvl") || text.toLowerCase().includes("null")) {
        newSQL = newSQL.replace(/LOWER\(c\.email\)/g, "NVL(LOWER(c.email), 'N/A')").replace(/SUM\(oi\.quantity/g, "NVL(SUM(oi.quantity");
        changes = ["Added NVL() null handling to email and total_amount fields"];
      }
      setGeneratedSQL(prev => ({ ...prev, sql: newSQL }));
      setChatMessages(prev => [...prev, {
        role: "assistant",
        content: `Applied: "${text}"\n\n(Demo mode — connect backend for full AI refinement)`,
        changes
      }]);
    } finally {
      setIsRefining(false);
    }
  };

  const downloadSQL = () => {
    if (!generatedSQL) return;
    const blob = new Blob([generatedSQL.sql], { type: "text/plain" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `oracle_query_${Date.now()}.sql`;
    a.click();
  };

  const navItems = [
    { id: "upload", icon: "ti-upload", label: "Upload" },
    { id: "dashboard", icon: "ti-code", label: "SQL Generator", disabled: !mapping },
  ];

  return (
    <div style={{ minHeight: "100vh", fontFamily: "var(--font-sans)", background: "var(--color-background-tertiary)" }}>
      <style>{`
        @keyframes spin { to { transform: rotate(360deg); } }
        @keyframes fadeIn { from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: translateY(0); } }
        .fade-in { animation: fadeIn 0.2s ease forwards; }
        button { font-family: inherit; }
        .nav-item:hover { background: var(--color-background-secondary) !important; }
        .quick-btn:hover { background: var(--color-background-info) !important; color: var(--color-text-info) !important; border-color: var(--color-border-info) !important; }
        .tab-btn:hover { background: var(--color-background-secondary) !important; }
        ::-webkit-scrollbar { width: 6px; height: 6px; }
        ::-webkit-scrollbar-track { background: transparent; }
        ::-webkit-scrollbar-thumb { background: var(--color-border-secondary); border-radius: 3px; }
      `}</style>

      {/* Header */}
      <header style={{ background: "var(--color-background-primary)", borderBottom: "0.5px solid var(--color-border-tertiary)", padding: "0 24px", height: 52, display: "flex", alignItems: "center", justifyContent: "space-between", position: "sticky", top: 0, zIndex: 100 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <div style={{ width: 28, height: 28, borderRadius: "var(--border-radius-md)", background: "var(--color-background-secondary)", border: "0.5px solid var(--color-border-secondary)", display: "flex", alignItems: "center", justifyContent: "center" }}>
            <i className="ti ti-database" style={{ fontSize: 14, color: "var(--color-text-primary)" }} aria-hidden="true" />
          </div>
          <span style={{ fontWeight: 500, fontSize: 14, color: "var(--color-text-primary)", letterSpacing: "-0.01em" }}>Oracle SQL Agent</span>
          <Badge variant="info">Enterprise</Badge>
        </div>
        <nav style={{ display: "flex", gap: 4 }}>
          {navItems.map(item => (
            <button
              key={item.id}
              className="nav-item"
              onClick={() => !item.disabled && setPage(item.id)}
              disabled={item.disabled}
              style={{ display: "flex", alignItems: "center", gap: 6, padding: "5px 12px", fontSize: 12, cursor: item.disabled ? "not-allowed" : "pointer", opacity: item.disabled ? 0.4 : 1, background: page === item.id ? "var(--color-background-secondary)" : "transparent", border: "0.5px solid", borderColor: page === item.id ? "var(--color-border-secondary)" : "transparent", borderRadius: "var(--border-radius-md)", color: "var(--color-text-primary)", transition: "all 0.1s" }}
            >
              <i className={`ti ${item.icon}`} style={{ fontSize: 13 }} aria-hidden="true" />
              {item.label}
            </button>
          ))}
        </nav>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          {mapping && <Badge variant="success"><i className="ti ti-check" style={{ fontSize: 10, marginRight: 4 }} aria-hidden="true" />{fileName}</Badge>}
        </div>
      </header>

      {/* Upload Page */}
      {page === "upload" && (
        <main style={{ maxWidth: 680, margin: "0 auto", padding: "48px 24px" }} className="fade-in">
          <h2 aria-hidden="true" style={{ display: "none" }}>Oracle SQL Generation Agent — Upload Mapping</h2>

          <div style={{ textAlign: "center", marginBottom: 40 }}>
            <div style={{ display: "inline-flex", alignItems: "center", gap: 8, padding: "5px 14px", background: "var(--color-background-secondary)", border: "0.5px solid var(--color-border-tertiary)", borderRadius: 99, marginBottom: 20 }}>
              <i className="ti ti-sparkles" style={{ fontSize: 12, color: "var(--color-text-secondary)" }} aria-hidden="true" />
              <span style={{ fontSize: 12, color: "var(--color-text-secondary)" }}>AI-Powered · Oracle SQL · Enterprise ETL</span>
            </div>
            <h1 style={{ fontSize: 28, fontWeight: 500, margin: "0 0 10px", letterSpacing: "-0.02em", color: "var(--color-text-primary)", lineHeight: 1.2 }}>
              Source-to-Target Mapping<br />to Oracle SQL
            </h1>
            <p style={{ color: "var(--color-text-secondary)", fontSize: 15, margin: 0, lineHeight: 1.6 }}>
              Upload your ETL mapping document and get production-ready<br />Oracle SQL queries in seconds.
            </p>
          </div>

          {/* How it works */}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 10, marginBottom: 32 }}>
            {[
              { icon: "ti-upload", label: "Upload", desc: "Excel or CSV mapping" },
              { icon: "ti-cpu", label: "AI Parse", desc: "Extract mappings & rules" },
              { icon: "ti-code", label: "Generate", desc: "Oracle SQL ready to use" },
            ].map((s, i) => (
              <div key={i} style={{ background: "var(--color-background-primary)", border: "0.5px solid var(--color-border-tertiary)", borderRadius: "var(--border-radius-lg)", padding: "14px 16px", textAlign: "center" }}>
                <div style={{ width: 32, height: 32, borderRadius: "var(--border-radius-md)", background: "var(--color-background-secondary)", display: "flex", alignItems: "center", justifyContent: "center", margin: "0 auto 10px" }}>
                  <i className={`ti ${s.icon}`} style={{ fontSize: 15, color: "var(--color-text-secondary)" }} aria-hidden="true" />
                </div>
                <p style={{ fontWeight: 500, fontSize: 13, margin: "0 0 3px", color: "var(--color-text-primary)" }}>{s.label}</p>
                <p style={{ fontSize: 11, color: "var(--color-text-tertiary)", margin: 0 }}>{s.desc}</p>
              </div>
            ))}
          </div>

          <UploadZone onFileUpload={handleFileUpload} isLoading={isUploading} />

          {uploadError && (
            <div style={{ marginTop: 12, padding: "10px 14px", background: "var(--color-background-danger)", border: "0.5px solid var(--color-border-danger)", borderRadius: "var(--border-radius-md)", fontSize: 13, color: "var(--color-text-danger)", display: "flex", alignItems: "center", gap: 8 }}>
              <i className="ti ti-alert-circle" style={{ fontSize: 14, flexShrink: 0 }} aria-hidden="true" />{uploadError}
            </div>
          )}

          <div style={{ textAlign: "center", marginTop: 20 }}>
            <p style={{ fontSize: 12, color: "var(--color-text-tertiary)", marginBottom: 10 }}>or try with sample data</p>
            <button onClick={loadSampleData} style={{ padding: "7px 20px", fontSize: 13, cursor: "pointer", background: "transparent", border: "0.5px solid var(--color-border-secondary)", borderRadius: "var(--border-radius-md)", color: "var(--color-text-secondary)" }}>
              <i className="ti ti-table" style={{ fontSize: 13, marginRight: 6 }} aria-hidden="true" />
              Load Sample ETL Mapping
            </button>
          </div>

          {/* Expected columns info */}
          <div style={{ marginTop: 32, padding: "14px 16px", background: "var(--color-background-secondary)", border: "0.5px solid var(--color-border-tertiary)", borderRadius: "var(--border-radius-lg)" }}>
            <p style={{ fontSize: 12, fontWeight: 500, color: "var(--color-text-secondary)", margin: "0 0 10px" }}>Recognized column headers</p>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
              {["Target Field", "Source Field", "Source Table", "Transformation Rule", "Join Condition", "Filter Criteria", "Data Type", "Nullable", "Notes"].map(c => (
                <code key={c} style={{ fontSize: 11, padding: "2px 7px", background: "var(--color-background-primary)", border: "0.5px solid var(--color-border-tertiary)", borderRadius: "var(--border-radius-md)", color: "var(--color-text-secondary)" }}>{c}</code>
              ))}
            </div>
          </div>
        </main>
      )}

      {/* Dashboard Page */}
      {page === "dashboard" && mapping && (
        <main style={{ display: "grid", gridTemplateColumns: "320px 1fr", minHeight: "calc(100vh - 52px)" }} className="fade-in">
          <h2 className="sr-only">SQL Generation Dashboard</h2>

          {/* Left Panel */}
          <aside style={{ background: "var(--color-background-primary)", borderRight: "0.5px solid var(--color-border-tertiary)", display: "flex", flexDirection: "column", overflow: "hidden" }}>
            <div style={{ padding: "16px", borderBottom: "0.5px solid var(--color-border-tertiary)" }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12 }}>
                <span style={{ fontSize: 12, fontWeight: 500, color: "var(--color-text-secondary)", textTransform: "uppercase", letterSpacing: "0.05em" }}>Mapping Document</span>
                <button onClick={() => setPage("upload")} style={{ fontSize: 11, padding: "3px 8px", cursor: "pointer", background: "transparent", border: "0.5px solid var(--color-border-tertiary)", borderRadius: "var(--border-radius-md)", color: "var(--color-text-tertiary)" }}>
                  <i className="ti ti-refresh" style={{ fontSize: 11 }} aria-hidden="true" /> Replace
                </button>
              </div>

              <div style={{ padding: "10px 12px", background: "var(--color-background-secondary)", border: "0.5px solid var(--color-border-tertiary)", borderRadius: "var(--border-radius-md)", marginBottom: 12 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}>
                  <i className="ti ti-file-spreadsheet" style={{ fontSize: 14, color: "var(--color-text-secondary)" }} aria-hidden="true" />
                  <span style={{ fontSize: 12, fontWeight: 500, color: "var(--color-text-primary)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{fileName}</span>
                  {useSample && <Badge variant="info">Sample</Badge>}
                </div>
                <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
                  <span style={{ fontSize: 11, color: "var(--color-text-tertiary)" }}><b style={{ color: "var(--color-text-primary)" }}>{mapping.mappings?.length || 0}</b> fields</span>
                  <span style={{ fontSize: 11, color: "var(--color-text-tertiary)" }}><b style={{ color: "var(--color-text-primary)" }}>{mapping.source_tables?.length || 0}</b> tables</span>
                  <span style={{ fontSize: 11, color: "var(--color-text-tertiary)" }}><b style={{ color: "var(--color-text-primary)" }}>{mapping.join_conditions?.length || 0}</b> joins</span>
                </div>
              </div>

              {/* Source tables */}
              <div style={{ marginBottom: 12 }}>
                <p style={{ fontSize: 11, color: "var(--color-text-tertiary)", margin: "0 0 6px", textTransform: "uppercase", letterSpacing: "0.04em" }}>Source Tables</p>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
                  {(mapping.source_tables || []).map(t => (
                    <code key={t} style={{ fontSize: 11, padding: "2px 7px", background: "var(--color-background-secondary)", border: "0.5px solid var(--color-border-tertiary)", borderRadius: "var(--border-radius-md)", color: "var(--color-text-info)" }}>{t}</code>
                  ))}
                  {mapping.target_table && (
                    <code style={{ fontSize: 11, padding: "2px 7px", background: "var(--color-background-success)", border: "0.5px solid var(--color-border-success)", borderRadius: "var(--border-radius-md)", color: "var(--color-text-success)" }}>→ {mapping.target_table}</code>
                  )}
                </div>
              </div>
            </div>

            {/* Mapping Preview */}
            <div style={{ padding: "12px 16px", flex: 1, overflow: "hidden", display: "flex", flexDirection: "column", gap: 12 }}>
              <p style={{ fontSize: 11, color: "var(--color-text-tertiary)", margin: 0, textTransform: "uppercase", letterSpacing: "0.04em" }}>Parsed Mappings</p>
              <div style={{ flex: 1, overflow: "auto" }}>
                <MappingPreview mapping={mapping} />
              </div>
            </div>

            {/* Generate button area */}
            <div style={{ padding: "12px 16px", borderTop: "0.5px solid var(--color-border-tertiary)" }}>
              <textarea
                value={additionalInstructions}
                onChange={e => setAdditionalInstructions(e.target.value)}
                placeholder="Optional: additional instructions (e.g. 'Add pagination', 'Use LEFT JOINs only')"
                style={{ width: "100%", padding: "8px 10px", fontSize: 12, fontFamily: "var(--font-sans)", background: "var(--color-background-secondary)", border: "0.5px solid var(--color-border-tertiary)", borderRadius: "var(--border-radius-md)", color: "var(--color-text-primary)", resize: "none", height: 60, marginBottom: 10, boxSizing: "border-box" }}
              />
              <button
                onClick={handleGenerateSQL}
                disabled={isGenerating}
                style={{ width: "100%", padding: "10px", fontSize: 13, fontWeight: 500, cursor: isGenerating ? "default" : "pointer", background: isGenerating ? "var(--color-background-secondary)" : "var(--color-background-primary)", border: "0.5px solid var(--color-border-primary)", borderRadius: "var(--border-radius-md)", color: "var(--color-text-primary)", display: "flex", alignItems: "center", justifyContent: "center", gap: 8, transition: "all 0.15s" }}
              >
                {isGenerating ? <><Spinner /> Generating Oracle SQL…</> : <><i className="ti ti-wand" style={{ fontSize: 14 }} aria-hidden="true" /> Generate Oracle SQL</>}
              </button>
            </div>
          </aside>

          {/* Right Panel */}
          <div style={{ display: "flex", flexDirection: "column", overflow: "hidden", maxHeight: "calc(100vh - 52px)" }}>
            {/* Tabs */}
            <div style={{ padding: "0 16px", borderBottom: "0.5px solid var(--color-border-tertiary)", background: "var(--color-background-primary)", display: "flex", alignItems: "center", gap: 4 }}>
              {[
                { id: "sql", icon: "ti-code", label: "SQL Output" },
                { id: "chat", icon: "ti-message", label: "AI Refinement", badge: chatMessages.length || null },
                { id: "explain", icon: "ti-info-circle", label: "Explanation" },
              ].map(t => (
                <button
                  key={t.id}
                  className="tab-btn"
                  onClick={() => setActiveTab(t.id)}
                  style={{ display: "flex", alignItems: "center", gap: 6, padding: "12px 14px", fontSize: 12, cursor: "pointer", background: "transparent", border: "none", borderBottom: `2px solid ${activeTab === t.id ? "var(--color-text-primary)" : "transparent"}`, color: activeTab === t.id ? "var(--color-text-primary)" : "var(--color-text-secondary)", fontWeight: activeTab === t.id ? 500 : 400, transition: "all 0.1s" }}
                >
                  <i className={`ti ${t.icon}`} style={{ fontSize: 13 }} aria-hidden="true" />
                  {t.label}
                  {t.badge ? <span style={{ background: "var(--color-background-secondary)", fontSize: 10, padding: "1px 5px", borderRadius: 99, border: "0.5px solid var(--color-border-tertiary)" }}>{t.badge}</span> : null}
                </button>
              ))}
            </div>

            {/* SQL Tab */}
            {activeTab === "sql" && (
              <div style={{ flex: 1, overflow: "auto", padding: 20 }}>
                {!generatedSQL && !isGenerating && (
                  <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", height: "100%", gap: 12, opacity: 0.6 }}>
                    <i className="ti ti-wand" style={{ fontSize: 40, color: "var(--color-text-tertiary)" }} aria-hidden="true" />
                    <p style={{ color: "var(--color-text-tertiary)", fontSize: 14, margin: 0, textAlign: "center" }}>Click "Generate Oracle SQL" to create your query<br />from the parsed mapping document</p>
                  </div>
                )}
                {isGenerating && (
                  <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", height: "60%", gap: 16 }}>
                    <Spinner />
                    <div style={{ textAlign: "center" }}>
                      <p style={{ color: "var(--color-text-primary)", fontSize: 14, fontWeight: 500, margin: "0 0 4px" }}>Generating Oracle SQL…</p>
                      <p style={{ color: "var(--color-text-tertiary)", fontSize: 12, margin: 0 }}>Analyzing {mapping.mappings?.length} field mappings across {mapping.source_tables?.length} tables</p>
                    </div>
                  </div>
                )}
                {generatedSQL && !isGenerating && (
                  <div className="fade-in">
                    {/* Stats row */}
                    <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 10, marginBottom: 20 }}>
                      {[
                        { label: "Query type", value: generatedSQL.query_type, icon: "ti-database" },
                        { label: "Tables used", value: generatedSQL.tables_used?.length || 0, icon: "ti-table" },
                        { label: "Fields mapped", value: mapping.mappings?.length || 0, icon: "ti-columns" },
                        { label: "Complexity", value: `${generatedSQL.complexity_score}/10`, icon: "ti-chart-bar" },
                      ].map(s => (
                        <div key={s.label} style={{ background: "var(--color-background-primary)", border: "0.5px solid var(--color-border-tertiary)", borderRadius: "var(--border-radius-md)", padding: "10px 12px" }}>
                          <p style={{ fontSize: 10, color: "var(--color-text-tertiary)", margin: "0 0 4px", textTransform: "uppercase", letterSpacing: "0.04em", display: "flex", alignItems: "center", gap: 4 }}>
                            <i className={`ti ${s.icon}`} style={{ fontSize: 11 }} aria-hidden="true" />{s.label}
                          </p>
                          <p style={{ fontSize: 15, fontWeight: 500, margin: 0, color: "var(--color-text-primary)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{s.value}</p>
                        </div>
                      ))}
                    </div>
                    <ComplexityMeter score={generatedSQL.complexity_score} />
                    <div style={{ marginTop: 16 }}>
                      <SQLViewer sql={generatedSQL.sql} onDownload={downloadSQL} />
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Chat Tab */}
            {activeTab === "chat" && (
              <div style={{ flex: 1, display: "flex", flexDirection: "column", overflow: "hidden" }}>
                {!generatedSQL ? (
                  <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", flexDirection: "column", gap: 10, opacity: 0.6 }}>
                    <i className="ti ti-message-off" style={{ fontSize: 36, color: "var(--color-text-tertiary)" }} aria-hidden="true" />
                    <p style={{ fontSize: 13, color: "var(--color-text-tertiary)", margin: 0 }}>Generate SQL first to enable AI refinement</p>
                  </div>
                ) : (
                  <>
                    {/* Quick prompts */}
                    <div style={{ padding: "10px 16px", borderBottom: "0.5px solid var(--color-border-tertiary)", display: "flex", gap: 6, overflowX: "auto", flexShrink: 0 }}>
                      {QUICK_PROMPTS.map(p => (
                        <button
                          key={p}
                          className="quick-btn"
                          onClick={() => handleSendChat(p)}
                          disabled={isRefining}
                          style={{ padding: "4px 10px", fontSize: 11, cursor: isRefining ? "default" : "pointer", background: "var(--color-background-secondary)", border: "0.5px solid var(--color-border-tertiary)", borderRadius: 99, color: "var(--color-text-secondary)", whiteSpace: "nowrap", transition: "all 0.1s", flexShrink: 0 }}
                        >
                          {p}
                        </button>
                      ))}
                    </div>

                    {/* Messages */}
                    <div style={{ flex: 1, overflowY: "auto", padding: "16px" }}>
                      {chatMessages.map((msg, i) => <ChatMessage key={i} message={msg} />)}
                      {isRefining && (
                        <div style={{ display: "flex", gap: 10, alignItems: "flex-start" }}>
                          <div style={{ width: 28, height: 28, borderRadius: "50%", background: "var(--color-background-secondary)", border: "0.5px solid var(--color-border-tertiary)", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                            <i className="ti ti-robot" style={{ fontSize: 13, color: "var(--color-text-secondary)" }} aria-hidden="true" />
                          </div>
                          <div style={{ padding: "10px 14px", background: "var(--color-background-secondary)", border: "0.5px solid var(--color-border-tertiary)", borderRadius: "var(--border-radius-lg)", display: "flex", gap: 6, alignItems: "center" }}>
                            <Spinner /><span style={{ fontSize: 13, color: "var(--color-text-tertiary)" }}>Refining query…</span>
                          </div>
                        </div>
                      )}
                      <div ref={chatEndRef} />
                    </div>

                    {/* Input */}
                    <div style={{ padding: "12px 16px", borderTop: "0.5px solid var(--color-border-tertiary)", display: "flex", gap: 8, background: "var(--color-background-primary)" }}>
                      <input
                        value={chatInput}
                        onChange={e => setChatInput(e.target.value)}
                        onKeyDown={e => e.key === "Enter" && !e.shiftKey && handleSendChat()}
                        placeholder="Describe a change… e.g. 'Add a filter for REGION = US'"
                        disabled={isRefining}
                        style={{ flex: 1, padding: "8px 12px", fontSize: 13, fontFamily: "var(--font-sans)", background: "var(--color-background-secondary)", border: "0.5px solid var(--color-border-secondary)", borderRadius: "var(--border-radius-md)", color: "var(--color-text-primary)", outline: "none" }}
                      />
                      <button
                        onClick={() => handleSendChat()}
                        disabled={isRefining || !chatInput.trim()}
                        style={{ padding: "8px 14px", fontSize: 13, cursor: isRefining || !chatInput.trim() ? "default" : "pointer", background: "var(--color-background-primary)", border: "0.5px solid var(--color-border-primary)", borderRadius: "var(--border-radius-md)", color: "var(--color-text-primary)", opacity: !chatInput.trim() ? 0.4 : 1, display: "flex", alignItems: "center", gap: 6 }}
                      >
                        {isRefining ? <Spinner /> : <i className="ti ti-send" style={{ fontSize: 14 }} aria-hidden="true" />}
                      </button>
                    </div>
                  </>
                )}
              </div>
            )}

            {/* Explain Tab */}
            {activeTab === "explain" && (
              <div style={{ flex: 1, overflow: "auto", padding: 20 }}>
                {!generatedSQL ? (
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "center", height: "60%", flexDirection: "column", gap: 10, opacity: 0.6 }}>
                    <i className="ti ti-info-circle" style={{ fontSize: 36, color: "var(--color-text-tertiary)" }} aria-hidden="true" />
                    <p style={{ fontSize: 13, color: "var(--color-text-tertiary)", margin: 0 }}>Generate SQL to see explanation</p>
                  </div>
                ) : (
                  <div className="fade-in">
                    <div style={{ background: "var(--color-background-primary)", border: "0.5px solid var(--color-border-tertiary)", borderRadius: "var(--border-radius-lg)", padding: "1rem 1.25rem", marginBottom: 16 }}>
                      <p style={{ fontSize: 12, fontWeight: 500, color: "var(--color-text-tertiary)", textTransform: "uppercase", letterSpacing: "0.04em", margin: "0 0 10px" }}>Query Explanation</p>
                      <p style={{ fontSize: 14, color: "var(--color-text-primary)", lineHeight: 1.7, margin: 0 }}>{generatedSQL.explanation}</p>
                    </div>

                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginBottom: 16 }}>
                      <div style={{ background: "var(--color-background-primary)", border: "0.5px solid var(--color-border-tertiary)", borderRadius: "var(--border-radius-lg)", padding: "1rem 1.25rem" }}>
                        <p style={{ fontSize: 12, fontWeight: 500, color: "var(--color-text-tertiary)", margin: "0 0 10px", textTransform: "uppercase", letterSpacing: "0.04em" }}>Tables Involved</p>
                        {generatedSQL.tables_used?.map(t => (
                          <div key={t} style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}>
                            <i className="ti ti-table" style={{ fontSize: 12, color: "var(--color-text-info)" }} aria-hidden="true" />
                            <code style={{ fontSize: 12, color: "var(--color-text-info)" }}>{t}</code>
                          </div>
                        ))}
                      </div>
                      <div style={{ background: "var(--color-background-primary)", border: "0.5px solid var(--color-border-tertiary)", borderRadius: "var(--border-radius-lg)", padding: "1rem 1.25rem" }}>
                        <p style={{ fontSize: 12, fontWeight: 500, color: "var(--color-text-tertiary)", margin: "0 0 10px", textTransform: "uppercase", letterSpacing: "0.04em" }}>Oracle Features Used</p>
                        {["NVL / NVL2 for null handling", "CASE WHEN expressions", "Aggregate functions", "Date arithmetic", "String operations"].slice(0, 4).map(f => (
                          <div key={f} style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}>
                            <i className="ti ti-check" style={{ fontSize: 11, color: "var(--color-text-success)" }} aria-hidden="true" />
                            <span style={{ fontSize: 12, color: "var(--color-text-secondary)" }}>{f}</span>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div style={{ background: "var(--color-background-secondary)", border: "0.5px solid var(--color-border-tertiary)", borderRadius: "var(--border-radius-lg)", padding: "14px 16px" }}>
                      <p style={{ fontSize: 12, fontWeight: 500, color: "var(--color-text-secondary)", margin: "0 0 8px" }}>Complexity analysis</p>
                      <ComplexityMeter score={generatedSQL.complexity_score} />
                      <p style={{ fontSize: 12, color: "var(--color-text-tertiary)", margin: "8px 0 0", lineHeight: 1.5 }}>
                        {generatedSQL.complexity_score <= 3 && "Simple query with minimal joins. Suitable for OLTP workloads."}
                        {generatedSQL.complexity_score > 3 && generatedSQL.complexity_score <= 6 && "Moderate complexity with multiple joins and transformations. Consider adding indexes on join columns."}
                        {generatedSQL.complexity_score > 6 && "Complex query with aggregations and multiple joins. Consider partitioning or materialized views for large datasets."}
                      </p>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </main>
      )}
    </div>
  );
}

import type { KnowledgeDocument } from "../../types/knowledge";

const kinds = {
  website: "Website",
  pdf: "PDF",
  text: "Text file",
  markdown: "Markdown file",
  docx: "Word file",
};

export default function KnowledgeList({
  docs,
  openVersions,
  update,
}: {
  docs: KnowledgeDocument[];
  openVersions: (doc: KnowledgeDocument) => void;
  update: (doc: KnowledgeDocument) => void;
}) {
  const groups = [
    {
      name: "Drafts",
      empty: "No drafts. Press “Add source” to load a file or website.",
      docs: docs.filter((d) => d.status === "draft"),
    },
    {
      name: "Live",
      empty: "Nothing is live, so the chatbot sends every question to a person.",
      docs: docs.filter((d) => d.status === "active"),
    },
    {
      name: "Archived",
      empty: "",
      docs: docs.filter((d) => d.status === "archived"),
    },
  ];
  return groups.map(
    (group) =>
      (group.docs.length > 0 || group.empty) && (
        <section className="admin-card" key={group.name}>
          <h2>
            {group.name}
            <span className="admin-count">{group.docs.length}</span>
          </h2>
          {!group.docs.length && <p className="admin-empty">{group.empty}</p>}
          {group.docs.map((d) => (
            <article className="admin-item" key={d.id}>
              <h3>{d.title}</h3>
              <p>
                {kinds[d.sourceType]}
                {d.versionNumber ? ` · Version ${d.versionNumber}` : ""}
              </p>
              <div className="admin-actions">
                <button onClick={() => openVersions(d)}>Versions</button>
                <button onClick={() => update(d)}>Update</button>
              </div>
            </article>
          ))}
        </section>
      ),
  );
}

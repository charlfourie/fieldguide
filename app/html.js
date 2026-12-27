// Turning text into safe HTML. Everything from a map file goes through here before it reaches the page.
export const escape = (text) => String(text ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const inline = (text) => escape(text)
  .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
  .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');

// The few marks that guides can use: ## headings, - lists, **bold** and [links](https://…). A blank line starts a paragraph.
export function formatText(text) {
  return String(text ?? '').replace(/\r/g, '').split(/\n{2,}/).map((block) => block.trim()).filter(Boolean).map((block) => {
    const lines = block.split('\n');
    if (lines.every((line) => /^[-*] /.test(line))) return `<ul>${lines.map((line) => `<li>${inline(line.slice(2))}</li>`).join('')}</ul>`;
    const heading = /^##? (.+)$/.exec(lines[0]);
    if (heading) return `<h2>${inline(heading[1])}</h2>${lines.length > 1 ? formatText(lines.slice(1).join('\n')) : ''}`;
    return `<p>${lines.map(inline).join('<br>')}</p>`;
  }).join('');
}

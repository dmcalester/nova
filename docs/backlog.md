# Backlog

## nova-temporal

- **Fuzzy vs. strict paste as a component param** — Currently `pattern` attribute enforces strict paste (native format only). A `fuzzy` mode (or richer `paste` attribute) could attempt to parse a wider range of human inputs: RFC 2822, Unix timestamps, natural language like "yesterday" or "now", ISO without timezone suffix. The `12-paste-chaos.html` edge-case demo is the test bed for this. Design question: should failed fuzzy parses clear the field, leave it unchanged, or show an error state?

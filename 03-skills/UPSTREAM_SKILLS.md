# Upstream Third-Party Skills (Not Vendored Here)

`ai-sync` intentionally ships **only original MIT-licensed rules, gates, hooks, and skills** (`strict-engineering-rules`, `product-design-ui-ux`, `prove-core-first`).

Third-party community skills, provider built-ins, and marketplace plugin caches are **never redistributed** inside this repository (enforced by `scripts/check-clean-repo.mjs`, GitHub Actions CI, and `prod-gate` `pre-commit`).

## Optional Community & Tool Skills (Install Directly From Upstream)

| Skill / Tool | Upstream Repository | Install Command |
| --- | --- | --- |
| **Graphify** | https://github.com/Graphify-Labs/graphify | `ai-sync setup-graphify` (or `uv tool install graphifyy==0.9.132`) |
| **Impeccable** | https://github.com/pbakaus/impeccable | Install directly from upstream per your CLI docs |
| **Vercel React & Web Guidelines** | https://github.com/vercel-labs/agent-skills | `npx skills add vercel-labs/agent-skills` |
| **Expo Skills** | https://github.com/expo/skills | `npx skills add expo/skills` |
| **Marketing / SEO Skills** | https://github.com/coreyhaines31/marketingskills | `npx skills add coreyhaines31/marketingskills` |
| **Taste Skill** | https://github.com/Leonxlnx/taste-skill | Install directly from upstream if desired |

Provenance metadata for GitHub-installed skills is tracked in `03-skills/agents-skill-lock.json` without vendoring third-party source files.

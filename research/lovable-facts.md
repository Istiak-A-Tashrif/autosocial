# Lovable: facts

Checked on 2026-12-30. The subject is Lovable (lovable.dev), the AI app builder.

## Origin

Source: https://lovable.dev/blog/2025-01-28-lovables-two-failed-launches-and-what-we-got-wrong-about-plg

- The title of the post is "Lovable's two Failed Launches and What we got wrong about PLG".
- The first name was GPT Engineer. The post says the early launches "failed to gain significant traction".
- Users saw GPT Engineer as a "fun tool", not as a serious platform.
- Launch 3 had a new name and a link to a backend (Supabase), with sign-in.

Source: https://api.github.com/repos/AntonOsika/gpt-engineer

- The repo was made on 2023-04-29. Its description says "Precursor to: https://lovable.dev". It is archived.

## What it does

Source: https://docs.lovable.dev/introduction/welcome.md

- The user describes an app in plain language. Lovable builds the frontend, backend, database and sign-in, with code that the user can edit.
- Lovable hosts the web app after the user publishes it.

Source: https://docs.lovable.dev/integrations/git-sync-overview.md

- Git sync keeps the code in a repository that the user owns, on GitHub, GitLab, Bitbucket or Azure DevOps. It works in two directions.

## Size

Source: https://lovable.dev/blog/two-years-of-lovable (2026-11-18). This is a claim of the company.

- "70 million projects", with "1.2 million more built every week". A project is not always a finished app.

## The security fault

Source: https://mattpalmer.io/posts/2025/05/statement-on-CVE-2025-48757/ (the researcher)

- A scan on 2025-03-21 analyzed 1,645 projects. It found 303 endpoints in 170 projects (about 10.3%) with inadequate access rules (Row Level Security).
- The scan started with sites on Lovable's showcase, "Launched". It is not a random sample. It read home pages only.

Source: https://nvd.nist.gov/vuln/detail/CVE-2025-48757

- An attacker with no sign-in could read or write database tables of generated sites, through 2025-04-15.
- The record is marked as disputed. Lovable says each customer is responsible for the data of their app.

## Now

Source: https://docs.lovable.dev/features/security.md

- Automatic checks run after each change that Lovable makes, and before the user publishes. They include database access rules.
- Exact words: "You are still responsible for your app's security."
- The checks "can't guarantee that your app is secure".

## Not used

- Money raised, valuation and revenue. The video does not need them, and some sources do not agree on revenue.

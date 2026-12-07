# Workspace access

Azure Static Web Apps enforces authentication on the server for every portal route and asset. Microsoft is the only enabled sign-in provider. Access requires the custom `workspace` role; the built-in `authenticated` role alone is insufficient. Auth endpoints and the access-denied page remain public so login and invitations can complete. Protected responses use Cache-Control: no-store.

## Grant access

Azure Portal > levchenko-home > Settings > Role Management > Invite. Select Microsoft Entra ID, enter the Microsoft account email, choose the site domain, assign `workspace`, and generate an invitation. Open the generated link and sign in with that account. Azure subscription ownership does not automatically grant the website role. Generate separate invitations for additional users. Remove access in Role Management.

## Verify after deployment

- A private browser window requesting `/`, `/index.html`, `/styles.css`, `/app.js`, or `/assets/logo.png` must redirect to Microsoft sign-in without returning protected content.
- Microsoft sign-in without the workspace role must return 403 with the invitation-required page.
- Accepting the invitation must allow the homepage and its assets to load.
- `/.auth/login/github` must return 404.
- Sign out using `/.auth/logout?post_logout_redirect_uri=/access-denied.html`; a fresh request to `/` must require login.

These rules cover this Static Web App only. Future separate apps and backend endpoints require their own access enforcement. Keep business data and credentials out of public GitHub repositories.

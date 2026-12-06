# Share a result / challenge a friend

After a finished test (practice, or a recruiter test whose recruiter has turned sharing on) the result page offers **Challenge a friend** and **Share my result**.
Each makes one share per attempt (`shares`), with a short code. The name on the card is typed by the person (first name is enough); nothing else about them is shown.

- Link people send: `API_URL/s/<code>?k=c` (challenge) or `?k=r` (result). It serves the preview tags and the picture, then sends the visitor to the web page `/c/<code>` or `/r/<code>`.
- Picture: `API_URL/share/<code>/image.png?k=c|r&size=og|square` (1200x630 for link previews, 1080x1080 to save and post).
- The web page needs no account. Guests take the test as guests and can save the score afterwards. The result page then compares their score with the challenger's.
- Recruiter tests can only be shared when the recruiter turns on "Let candidates share their result" for that test (off by default). Closed tests show "This test is closed".

Setup: set `VITE_API_URL` on the web app and `API_PUBLIC_URL` and `APP_URL` on the API. Without `VITE_API_URL` the plain `/c/<code>` link is shared and chats will not show the picture.

## Links on your own domain
`apps/web/vercel.json` forwards `/s/*`, `/share/*/image.png` and `/notifications/*` on the site to the API, so a share link reads `https://jobsprep.online/s/<code>`.
On the API (Render) set `API_PUBLIC_URL=https://jobsprep.online` and `APP_URL=https://jobsprep.online`, so the preview tags, pictures and email unsubscribe links all use the site address.
If the API address changes, update it in `apps/web/vercel.json`.

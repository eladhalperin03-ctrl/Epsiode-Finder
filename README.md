# Spotify Podcast Finder (PWA prototype)

## Completion status
The app requests the `user-read-playback-position` scope. Spotify documents `resume_point.fully_played` and `resume_point.resume_position_ms` on episode objects when the token has this scope. The app sorts the full show catalogue, applies prefix exclusions, and skips episodes with `fully_played: true`. If Spotify omits progress data, it stops rather than guessing.

## Run locally
A PWA needs HTTPS (or localhost for development). For a quick local test:
```bash
python -m http.server 8000
```
Open `http://localhost:8000` on the same device.

## Deploy
Upload the contents of this folder to an HTTPS static host (for example GitHub Pages, Cloudflare Pages, or Netlify). Do not open `index.html` as a `file://` URL.

## Spotify setup
1. Create an app at https://developer.spotify.com/dashboard
2. Add the deployed app URL as a Redirect URI, exactly matching the URI shown on the Connect screen (including trailing slash/path).
3. Copy the Client ID into the app.
4. Connect using Spotify authorization.

The app uses Authorization Code with PKCE and requests:
- `user-read-private`
- `user-library-read`
- `user-read-playback-position`

No client secret is embedded in the PWA.

## Current functionality
- Spotify OAuth PKCE
- Load saved podcasts (`GET /me/shows`)
- Load show episode catalogue (`GET /shows/{id}/episodes`)
- Sort oldest/newest
- Exclude completed episodes using `resume_point.fully_played`
- Exclude episode titles by prefix (case-insensitive)
- Open selected episode in Spotify

## Spotify Development Mode
As of 2026, new Development Mode apps require the app owner to have Spotify Premium and are limited to five authorized users. Spotify can also change which endpoints are available in Development Mode; if the show-episodes endpoint returns 403, check the current Spotify migration guide.

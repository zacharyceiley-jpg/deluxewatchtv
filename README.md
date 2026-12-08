# Deluxe Watch Admin

A GitHub Pages admin dashboard for the Deluxe Watch Supabase catalogue.

## Features
- Supabase email/password sign-in
- Admin allowlist check using `public.dw_admins`
- Add and edit movie records, upload posters and video files
- Add TV shows, seasons and episodes with optional episode images
- Browse and delete movie/show catalogue records

## Deploy
1. Push the repository to GitHub.
2. Open **Settings → Pages**.
3. Set the source to **Deploy from a branch**, choose `main` and `/ (root)`.
4. Save, then open the Pages URL once deployment completes.

## Supabase setup
1. In Supabase Authentication, create the admin user.
2. Open SQL Editor and run `supabase-setup.sql`.
3. Copy the admin user's UUID from Authentication → Users.
4. Run:
   ```sql
   insert into public.dw_admins (user_id)
   values ('YOUR-AUTH-USER-UUID');
   ```
5. Confirm the `deluxe-watch-media` bucket and its upload limits in Storage.
6. Sign in to the dashboard using that admin account.

The publishable key in `app.js` is intended for browser use. Never put a Supabase secret/service-role key in this repository.

## Upload limits
Supabase Storage limits apply. Check the project's global and bucket-level file size limits before uploading videos. Large video streaming may need a dedicated video delivery service or a Storage plan with suitable limits.

Only upload videos and images that you own or have permission to distribute.

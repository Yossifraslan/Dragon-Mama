// Supabase connection for the public site and the admin page.
// The publishable key is SAFE to expose in the browser: what it can do is
// limited by the Row Level Security policies in the database
// (anyone can read the menu; only the owner can change it).
window.DM_CONFIG = {
  SUPABASE_URL: "https://dpzwzbblkrlnjiugekoq.supabase.co",
  SUPABASE_KEY: "sb_publishable_cBrhCQ8Ct1bgTkrdolnmkA_gkqgmEPr",
  BUCKET: "menu-images",
};

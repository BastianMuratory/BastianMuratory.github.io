// Shared projects data - used by projects.html and index.html
//
//   title       shown on the card and in the page header
//   period      small pill on the card image
//   type        professional | personal | academic
//   description the one-paragraph summary on the card
//   tags        comma separated, lowercase — drives the filter buttons
//   tech        optional array of pretty labels for the chips
//               (falls back to `tags` when missing)
//   image       card thumbnail, path written from inside pages/
//   page        canvas page, relative to pages/  (empty = no page yet,
//               the card then shows "Coming soon" and is not clickable)
//
// Canvas pages are built visually in pages/canvas-editor.html and
// exported into pages/projects/.
const projectsData = [
  // Personal Projects
  {
    title: "Pokémon Lost Explorer",
    period: "2026",
    type: "personal",
    description: "A Pokémon fangame played like Into the Breach: small isometric boards, attacks announced before they land, pushes and undo — plus adventure books anyone can write in the game and share as one file. Godot 4.4, phone and desktop.",
    tags: "godot,gdscript,game,android",
    tech: ["Godot 4.4", "GDScript", "JSON data", "Python", "Android"],
    image: "../assets/images/Projects/lost-explorer-cover.jpg",
    page: "projects/pokemon-lost-explorer.html"
  },
  {
    title: "Alien RPG Access Badges",
    period: "2026",
    type: "personal",
    description: "Double-sided corporate ID badges for an Alien RPG table: one JSON file in, 300 DPI badge faces and a duplex-ready A4 print sheet out, each styled after its company's logo colours. Pure Python with Pillow and ReportLab.",
    tags: "python,pillow,print,tabletop",
    tech: ["Python", "Pillow", "ReportLab", "JSON"],
    image: "../assets/images/Projects/alien-badges-cover.jpg",
    page: "projects/alien-access-badges.html"
  },
  {
    title: "OctoFlow",
    period: "2026",
    type: "personal",
    description: "A small fleet manager for a drone team: one card per airframe with its radio, payload and encoder, a flight log and a maintenance history behind each. Flask + SQLite on the back, 23 KB of framework-free JavaScript on the front.",
    tags: "python,flask,sqlite,javascript",
    tech: ["Python", "Flask", "SQLite", "JavaScript"],
    image: "../assets/images/Projects/octoflow-cover.jpg",
    page: "projects/octoflow.html"
  },
  {
    title: "Bugtrack",
    period: "2026",
    type: "personal",
    description: "A bug and feature tracker for a small team, running offline on a Raspberry Pi: card grids, a Kanban board per release, image uploads and a five-criteria rating. Flask with four JSON files written atomically under a lock — no database server, no CDN.",
    tags: "python,flask,json,raspberry-pi",
    tech: ["Python", "Flask", "JSON", "JavaScript", "Raspberry Pi"],
    image: "../assets/images/Projects/bugtracker-cover.jpg",
    page: "projects/bugtracker.html"
  }
];

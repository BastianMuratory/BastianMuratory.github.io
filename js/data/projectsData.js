// Shared projects data - used by projects.html and index.html
//
//   title       shown on the card and in the page header
//   period      small pill on the card image
//   type        professional | personal | academic
//   description one short sentence on the card (keep it simple)
//   tags        comma separated, lowercase — drives the filter buttons
//   tech        optional array of pretty labels for the chips (2-3 is plenty)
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
    description: "A Pokémon tactics game in the spirit of Into the Breach, for phone and PC.",
    tags: "godot,gdscript,game,android",
    tech: ["Godot 4.4", "GDScript", "Android"],
    image: "../assets/images/Projects/lost-explorer-cover.jpg",
    page: "projects/pokemon-lost-explorer.html"
  },
  {
    title: "Alien RPG Access Badges",
    period: "2026",
    type: "personal",
    description: "Printable ID badges for the players at my Alien RPG table.",
    tags: "python,pillow,print,tabletop",
    tech: ["Python", "Pillow", "ReportLab"],
    image: "../assets/images/Projects/alien-badges-cover.jpg",
    page: "projects/alien-access-badges.html"
  },
  {
    title: "OctoFlow",
    period: "2026",
    type: "personal",
    description: "A simple app to keep track of a drone team's fleet.",
    tags: "python,flask,sqlite,javascript",
    tech: ["Python", "Flask", "JavaScript"],
    image: "../assets/images/Projects/octoflow-cover.jpg",
    page: "projects/octoflow.html"
  },
  {
    title: "Bugtrack",
    period: "2026",
    type: "personal",
    description: "A bug and feature tracker for a small team, running on a Raspberry Pi.",
    tags: "python,flask,json,raspberry-pi",
    tech: ["Python", "Flask", "Raspberry Pi"],
    image: "../assets/images/Projects/bugtracker-cover.jpg",
    page: "projects/bugtracker.html"
  }
];

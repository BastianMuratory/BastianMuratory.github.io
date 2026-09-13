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
  // Professional Projects
  {
    title: "Industrial Robotics System",
    period: "2023 - 2024",
    type: "professional",
    description: "THIS IS FAKE PROJECT USED AS PLACEHOLDER",
    tags: "c++,embedded,robotique",
    tech: ["C++", "Embedded", "Robotics"],
    image: "",
    page: ""
  },
  {
    title: "IoT Monitoring Application",
    period: "2022 - 2023",
    type: "professional",
    description: "THIS IS FAKE PROJECT USED AS PLACEHOLDER",
    tags: "python,iot,cloud",
    tech: ["Python", "IoT", "Cloud"],
    image: "",
    page: ""
  },
  // Personal Projects
  {
    title: "Aquarium Monitor",
    period: "2025",
    type: "personal",
    description: "An ESP32 watching 300 litres of water so I don't have to: three temperature probes, a float switch, and a dashboard that shouts before the fish do.",
    tags: "c++,embedded,iot",
    tech: ["C++", "ESP32", "MQTT", "Grafana"],
    image: "../assets/images/Projects/aquarium-monitor-cover.png",
    page: "projects/aquarium-monitor.html"
  },
  {
    title: "Creative Sketches Project",
    period: "2024",
    type: "personal",
    description: "THIS IS FAKE PROJECT USED AS PLACEHOLDER",
    tags: "processing,creative-coding,generative-art",
    tech: ["Processing", "Creative Coding"],
    image: "",
    page: ""
  },
  {
    title: "Personal Web Portfolio",
    period: "2024",
    type: "personal",
    description: "THIS IS FAKE PROJECT USED AS PLACEHOLDER",
    tags: "html5,css3,javascript",
    tech: ["HTML5", "CSS3", "JavaScript"],
    image: "",
    page: ""
  },
  // Academic Projects
  {
    title: "Autonomous Competition Robot",
    period: "2023",
    type: "academic",
    description: "THIS IS FAKE PROJECT USED AS PLACEHOLDER",
    tags: "python,computer-vision,robotique",
    tech: ["Python", "Computer Vision", "Robotics"],
    image: "",
    page: ""
  },
  {
    title: "Object Tracking System",
    period: "2022",
    type: "academic",
    description: "THIS IS FAKE PROJECT USED AS PLACEHOLDER",
    tags: "opencv,python,image-processing",
    tech: ["OpenCV", "Python", "Image Processing"],
    image: "",
    page: ""
  }
];

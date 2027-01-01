import type { SectionCopy } from "@/types";

export const sections = {
  about: {
    id: "about",
    title: "About",
    intro: "AI and software engineer, heading into cybersecurity research.",
  },
  now: {
    id: "now",
    title: "Now",
    intro: "What I am focused on at the moment.",
  },
  experience: {
    id: "experience",
    title: "Experience",
    intro: "Internships and roles since 2020, newest first.",
  },
  projects: {
    id: "projects",
    title: "Projects",
    intro: "Personal projects across applied AI, Tunisian-market products, cybersecurity, Rust systems engineering, DevOps, full-stack web and mobile.",
  },
  research: {
    id: "research",
    title: "Research",
    intro: "The questions I want to work on next.",
  },
  cv: {
    id: "cv",
    title: "Education",
    intro: "A Master's in cybersecurity on top of a software engineering degree. The full CV is one page, printable and downloadable.",
  },
  certifications: {
    id: "certifications",
    title: "Certifications",
    intro: "Certifications and verified course certificates in Generative & Agentic AI, networking, cloud and Agile delivery.",
  },
  community: {
    id: "community",
    title: "Community",
    intro: "I co-organize Google Developer Groups Carthage and help run tech events in Tunis.",
  },
  skills: {
    id: "skills",
    title: "Skills",
    intro: "Languages, frameworks and tools I have worked with.",
  },
  timeline: {
    id: "timeline",
    title: "Timeline",
    intro: "From high school to today.",
  },
  languages: {
    id: "languages",
    title: "Languages",
    intro: "The languages I speak and work in.",
  },
  contact: {
    id: "contact",
    title: "Contact",
    intro: "Whether you have a research topic in cybersecurity, an AI project, or a web or mobile app to build, send me a message on LinkedIn. My code is on GitHub.",
  },
} satisfies Record<string, SectionCopy>;

export const pageCopy = {
  projects: {
    title: "Projects",
    description:
      "Personal projects by Mahmoud Mansouri: local-first AI and agentic RAG systems, Rust systems tools and inference engines, privacy-preserving Tunisian-market apps, cybersecurity platforms and full-stack software.",
    intro: "Filter by type or search by name and technology. Each project has its own page.",
  },
  posts: {
    title: "LinkedIn posts",
    description: "Posts by Mahmoud Mansouri on LinkedIn: community events with GDG Carthage, certifications, learning and milestones.",
    intro: "What I have shared on LinkedIn since 2024: community events, certifications, learning and milestones. Each post opens on LinkedIn.",
  },
  cv: {
    title: "CV",
    description: "CV of Mahmoud Mansouri on one page: experience, education, certifications, skills and languages, ready to print or download as a PDF.",
    intro: "Everything on one page, laid out like a printed CV. Print it from here, or download the PDF.",
  },
  notFound: {
    title: "This page does not exist",
    body: "The link may be out of date, or the address has a typo. Try the search, or start again from one of these pages.",
  },
};

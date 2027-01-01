import type { Profile } from "@/types";

export const profile: Profile = {
  name: "Mahmoud Mansouri",
  initials: "MM",
  role: "AI & software engineer",
  headline: "AI & software engineer and Master's student in cybersecurity.",
  tagline:
    "Currently a cybersecurity intern at NoBreach. I build local-first AI systems, agentic RAG workflows and secure software, focused on applied AI, software security, vulnerability discovery and AI-assisted cybersecurity.",
  bio: [
    "I am a software and AI engineer and a Master's student in Cybersecurity at Université Internationale de Tunis (UIT), currently working as a cybersecurity intern at NoBreach. My work sits at the intersection of applied AI, cybersecurity and full-stack software engineering.",
    "I build privacy-first local AI systems—spanning agentic RAG, tool-using agents, offline speech and OCR pipelines, and grounded LLM verification—alongside security engineering in software security, vulnerability discovery, cryptographic vaults and systems security. I am looking for a research internship or a Master's thesis as a pathway toward a PhD in cybersecurity, and I am also open to building AI, web and mobile applications.",
    "Outside work and study, I co-organize Google Developer Groups Carthage, where I help run DevFest, Google I/O Extended and International Women's Day events. I hold 10 verified IBM Generative and Agentic AI certificates on edX, along with AWS Cloud Practitioner and Professional Scrum Master certifications.",
  ],
  focus: [
    {
      icon: "ai",
      title: "Applied AI & local LLMs",
      body: "Local-first generative, multimodal and agentic AI systems—grounded RAG, tool-using agents, PyTorch/Transformers fine-tuning, and offline OCR and speech pipelines—built in projects like CodeExplainer, Multimodal Studio, Private PDF & Notes RAG, LocalRAG, CorridorOS Local, Wraqi Local, DwaFinder and CarnetVoice.",
      tools: ["Python", "Ollama", "WebLLM", "PyTorch", "LangGraph", "Orama", "OpenCV"],
    },
    {
      icon: "security",
      title: "Cybersecurity",
      body: "Cybersecurity intern at NoBreach focused on software security, vulnerability discovery, systems security and AI-assisted defense—backed by air-gapped SQLCipher vaults, prompt-injection hardening, Ed25519 verification and FinCrime Graph tamper-evident audit trails.",
    },
    {
      icon: "web",
      title: "Software engineering",
      body: "Full-stack web, mobile and offline-first PWA products for Tunisian-market and enterprise workflows, mostly with Python/FastAPI, Java/Spring Boot, Next.js, React and TypeScript.",
      tools: ["FastAPI", "Spring Boot", "Next.js", "React", "TypeScript", "PostgreSQL", "SQLite"],
    },
  ],
  location: "Tunisia",
  timezone: "GMT+1 (Tunisia)",
  email: "mahmoudmansouri2001@gmail.com",
  photo: {
    src: "/images/profile.svg",
    alt: "Mahmoud Mansouri",
    width: 640,
    height: 640,
  },
  languagesSpoken: ["Arabic", "French", "English"],
  availability: {
    status: "open-to-work",
    label: "Open to research, AI & app projects",
    detail: "Research, thesis, AI or app development",
  },
  socials: [
    {
      kind: "github",
      label: "GitHub",
      handle: "MahmoudMans",
      href: "https://github.com/MahmoudMans",
    },
    {
      kind: "linkedin",
      label: "LinkedIn",
      handle: "in/mahmoud-mansouri-6548b41b6",
      href: "https://www.linkedin.com/in/mahmoud-mansouri-6548b41b6/",
    },
  ],
};

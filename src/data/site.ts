import type { SiteConfig } from "@/types";

function resolveSiteUrl(): string {
  const explicit = process.env.NEXT_PUBLIC_SITE_URL;
  if (explicit) return explicit.replace(/\/+$/, "");
  const host = process.env.NEXT_PUBLIC_VERCEL_PROJECT_PRODUCTION_URL ?? process.env.VERCEL_PROJECT_PRODUCTION_URL;
  if (host) return `https://${host}`;
  return "http://localhost:3000";
}

export const site: SiteConfig = {
  name: "Mahmoud Mansouri",
  title: "Mahmoud Mansouri, AI & software engineer, cybersecurity student",
  description:
    "Software and AI engineer, Master's student in cybersecurity at UIT, and cybersecurity intern at NoBreach. Building local-first AI systems, agentic RAG workflows, and security-focused software. Experience, projects, research interests, certifications and CV.",
  url: resolveSiteUrl(),
  locale: "en_US",
  keywords: [
    "Mahmoud Mansouri",
    "applied AI",
    "generative AI",
    "agentic AI",
    "local LLMs",
    "RAG",
    "cybersecurity",
    "software security",
    "vulnerability discovery",
    "systems security",
    "AI-assisted cybersecurity",
    "software engineer",
    "GDG Carthage",
    "Google Developer Groups",
    "Tunisia",
  ],
  ogImageAlt: "Mahmoud Mansouri, AI and software engineer, cybersecurity student",
  ogTagline: "Applied AI & software engineer, Master's student in cybersecurity.",
  footerNote: "Designed and built in Tunisia. Set in IBM Plex Mono and Sora.",
  cvFileName: "Mahmoud-Mansouri-CV.pdf",
};

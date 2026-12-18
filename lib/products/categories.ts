import type { ProductCategorySummary } from "./types";

export interface CategoryGroupDefinition {
  id: string;
  label: string;
  keywords: string[];
  commonCategories: string[];
}

export const DIGITAL_ASSET_CATEGORY_GROUPS: CategoryGroupDefinition[] = [
  {
    id: "templates-productivity",
    label: "Templates & Productivity",
    keywords: [
      "template",
      "planner",
      "notion",
      "spreadsheet",
      "excel",
      "resume",
      "cv",
      "checklist",
      "presentation",
      "deck",
    ],
    commonCategories: [
      "Template",
      "Notion Templates",
      "Planners",
      "Spreadsheets",
      "Resume & CV",
      "Checklists",
      "Presentations",
    ],
  },
  {
    id: "study-learning",
    label: "Study & Learning",
    keywords: [
      "note",
      "course",
      "guide",
      "ebook",
      "book",
      "swipe",
      "cheat",
      "language",
      "flashcard",
      "exam",
      "study",
      "tutorial",
    ],
    commonCategories: [
      "Notes",
      "Courses",
      "Guides",
      "Ebooks",
      "Swipe Files and Cheat Sheets",
      "Languages",
      "Flashcards",
      "Exam Prep",
    ],
  },
  {
    id: "tech-code-ai",
    label: "Tech, Code & AI",
    keywords: [
      "program",
      "code",
      "snippet",
      "prompt",
      "ai",
      "ui kit",
      "component",
      "script",
      "workflow",
      "automation",
      "software",
    ],
    commonCategories: [
      "Programs",
      "Code Snippets",
      "AI Prompts",
      "UI Kits",
      "Automation Workflows",
    ],
  },
  {
    id: "business-creative",
    label: "Business & Creative",
    keywords: [
      "business",
      "marketing",
      "finance",
      "tax",
      "comic",
      "design",
      "art",
      "icon",
      "font",
      "hack",
    ],
    commonCategories: [
      "Business",
      "Marketing",
      "Finance & Tax",
      "Comics",
      "Design Assets",
      "Hacks",
    ],
  },
];

export interface OrganizedCategoryGroup {
  id: string;
  label: string;
  categories: ProductCategorySummary[];
}

export function resolveCategoryGroup(categoryName: string): {
  id: string;
  label: string;
} {
  const lower = categoryName.trim().toLowerCase();
  for (const group of DIGITAL_ASSET_CATEGORY_GROUPS) {
    if (group.keywords.some((kw) => lower.includes(kw))) {
      return { id: group.id, label: group.label };
    }
  }
  return { id: "more", label: "More Categories" };
}

/**
 * Organizes live database categories into structured digital-asset groups
 * so growing category lists stay clean, searchable, and free of empty categories.
 */
export function groupLiveCategories(
  categories: ProductCategorySummary[]
): OrganizedCategoryGroup[] {
  const map = new Map<string, OrganizedCategoryGroup>();

  for (const def of DIGITAL_ASSET_CATEGORY_GROUPS) {
    map.set(def.id, { id: def.id, label: def.label, categories: [] });
  }
  map.set("more", { id: "more", label: "More Categories", categories: [] });

  for (const cat of categories) {
    if (!cat.category || cat.product_count <= 0) continue;
    const target = resolveCategoryGroup(cat.category);
    map.get(target.id)?.categories.push(cat);
  }

  return Array.from(map.values()).filter((g) => g.categories.length > 0);
}

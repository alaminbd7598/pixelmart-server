/** Starter content for a new database. The files are in seed/files and are real, small products. */
export const categories = [
  { name: "Website Templates", description: "Ready-made pages in HTML and CSS" },
  { name: "UI Kits", description: "Interface components to build with" },
  { name: "Source Code", description: "Starters, hooks and scripts" },
  { name: "Illustrations", description: "Scenes and icons as editable vectors" },
  { name: "Presentation Templates", description: "Slide decks for reports and pitches" },
  { name: "E-books", description: "Short guides and workbooks" },
];

export const sellers = [
  {
    key: "nodi",
    storeName: "Studio Nodi",
    bio: "Websites and interface kits in plain HTML and CSS. No build step, no surprises.",
  },
  {
    key: "loopline",
    storeName: "Loopline",
    bio: "Small pieces of code that you can read in one sitting and own completely.",
  },
  {
    key: "tuli",
    storeName: "Tuli Works",
    bio: "Vector scenes and icons with flat colours, made to be recoloured.",
  },
  {
    key: "kagoj",
    storeName: "Kagoj Press",
    bio: "Slides and short books for people who explain things for a living.",
  },
];

interface SeedProduct {
  name: string;
  file: string;
  seller: string;
  category: string;
  price: number;
  discountPrice?: number;
  images: number;
  tags: string[];
  shortDescription: string;
  description: string;
}

const needsNothing = "Needs a browser and a text editor. There is nothing to install.";

export const products: SeedProduct[] = [
  {
    name: "Harbor Cafe Website",
    file: "harbor-cafe-website.zip",
    seller: "nodi",
    category: "Website Templates",
    price: 24,
    discountPrice: 18,
    images: 2,
    tags: ["html", "css", "restaurant", "landing page", "cafe"],
    shortDescription: "A one-page website for a cafe or small restaurant, with a menu, opening hours and a drawn header.",
    description: `A warm one-page site for a cafe, bakery or small restaurant.\n\nWhat is inside: index.html, style.css, a README and the licence. The page has a header, a two-column menu, opening hours, an address section and an SVG drawing that you can recolour.\n\nAll colours are variables at the top of the stylesheet. The layout works on phones, tablets and desktops.\n\n${needsNothing}`,
  },
  {
    name: "Folio Portfolio Website",
    file: "folio-portfolio-website.zip",
    seller: "nodi",
    category: "Website Templates",
    price: 19,
    images: 2,
    tags: ["html", "css", "portfolio", "designer", "javascript"],
    shortDescription: "A one-page portfolio for designers with large type and a project filter written in plain JavaScript.",
    description: `A one-page portfolio for designers and other makers.\n\nWhat is inside: index.html, style.css, script.js, a README and the licence. The page has a big opening line, a project grid, a filter by kind of work and an about section.\n\nAdd a project by copying one list item. The sample covers are drawn with CSS, so there are no stock images to replace.\n\n${needsNothing}`,
  },
  {
    name: "Grain Dashboard Kit",
    file: "grain-dashboard-kit.zip",
    seller: "nodi",
    category: "UI Kits",
    price: 32,
    discountPrice: 25,
    images: 1,
    tags: ["dashboard", "admin", "css", "components", "ui kit"],
    shortDescription: "Nine dashboard components in one CSS file, shown together on a working example page.",
    description: `Nine components for admin pages and dashboards: sidebar, title row, button, stat strip, card, bar chart, progress list, table and status tag.\n\nWhat is inside: grain.css, an example page that uses every component, a README and the licence.\n\nThe bar chart is plain CSS, so there is no chart library to load. Change seven variables to match your brand.\n\n${needsNothing}`,
  },
  {
    name: "Tally Form Kit",
    file: "tally-form-kit.zip",
    seller: "nodi",
    category: "UI Kits",
    price: 22,
    images: 1,
    tags: ["forms", "checkout", "accessibility", "css", "ui kit"],
    shortDescription: "Form and checkout pieces with real labels, clear errors and a visible focus ring.",
    description: `The parts of a checkout that are easy to get wrong, done carefully: progress steps, text fields, error messages, option cards, a checkbox row, a discount code and an order summary.\n\nWhat is inside: tally.css, an example checkout page, a README and the licence.\n\nEvery field has a real label, errors are linked to their field and the focus ring is easy to see.\n\n${needsNothing}`,
  },
  {
    name: "Express JWT Starter",
    file: "express-jwt-starter.zip",
    seller: "loopline",
    category: "Source Code",
    price: 29,
    discountPrice: 21,
    images: 2,
    tags: ["express", "node", "jwt", "authentication", "api"],
    shortDescription: "A small Express 5 API with register, login, token checks and role checks, ready for your database.",
    description: `A starting point for an Express 5 API with accounts.\n\nWhat is inside: register and login routes, scrypt password hashing, 15-minute tokens signed with jose, a login check, a role check, a password test, a README and the licence.\n\nUsers are kept in memory until you connect a database, so data is lost when the server restarts. This is a starter, not a finished product.\n\nNeeds Node.js 20.6 or newer.`,
  },
  {
    name: "React Table Hooks",
    file: "react-table-hooks.zip",
    seller: "loopline",
    category: "Source Code",
    price: 16,
    images: 2,
    tags: ["react", "typescript", "hooks", "table", "pagination"],
    shortDescription: "Two typed React hooks for searching, sorting, paging and selecting rows, with no dependencies.",
    description: `Two hooks that hold the logic of a table and leave the markup to you.\n\nuseTable searches, sorts and pages through rows in the browser. useSelection remembers ticked rows when the page changes.\n\nWhat is inside: both hooks in TypeScript, an accessible example table, a README and the licence.\n\nNeeds React 18 or newer. Made for lists that are already loaded, not for server-side paging.`,
  },
  {
    name: "Quiet Hills Landscape Scenes",
    file: "quiet-hills-scenes.zip",
    seller: "tuli",
    category: "Illustrations",
    price: 14,
    images: 2,
    tags: ["svg", "landscape", "vector", "background", "nature"],
    shortDescription: "Eight flat landscape scenes as SVG: dawn, noon, dusk, rain, autumn, snow, desert and night.",
    description: `Eight calm landscapes for headers, empty pages and cards: dawn, noon, dusk, rain, autumn, snow, desert and night.\n\nWhat is inside: 8 SVG files at 800 by 600, a README and the licence.\n\nThe shapes use flat fills without gradients or filters, so recolouring takes a minute.\n\nOpens in Figma, Illustrator, Inkscape and every browser.`,
  },
  {
    name: "Desk Line Icons",
    file: "desk-line-icons.zip",
    seller: "tuli",
    category: "Illustrations",
    price: 12,
    discountPrice: 8,
    images: 2,
    tags: ["icons", "svg", "line icons", "office", "interface"],
    shortDescription: "Twenty-four line icons of things on and around a desk, as SVG on a 24-pixel grid.",
    description: `Twenty-four icons with one consistent line: lamp, notebook, pencil, mug, clock, calendar, folder, laptop, plant and fifteen more.\n\nWhat is inside: 24 SVG files, a README and the licence.\n\nThe icons use currentColor, so they take the text colour of your page.\n\nWorks in any design tool or directly in HTML.`,
  },
  {
    name: "Quarter Report Deck",
    file: "quarter-report-deck.pptx",
    seller: "kagoj",
    category: "Presentation Templates",
    price: 21,
    images: 2,
    tags: ["powerpoint", "business", "report", "slides", "charts"],
    shortDescription: "An eight-slide quarterly report with two editable charts and prompts that tell you what to write.",
    description: `A quarterly report that starts with the result and is honest about what did not work.\n\nWhat is inside: one PPTX file with 8 widescreen slides. They cover the summary, revenue, what worked, what did not, spending, goals and questions for the board.\n\nBoth charts are real chart objects. Right-click and choose Edit Data to use your own numbers. The numbers in the file are placeholders.\n\nOpens in PowerPoint, Keynote, Google Slides and LibreOffice.`,
  },
  {
    name: "Ten-Minute Pitch Deck",
    file: "ten-minute-pitch-deck.pptx",
    seller: "kagoj",
    category: "Presentation Templates",
    price: 26,
    discountPrice: 19,
    images: 2,
    tags: ["pitch deck", "startup", "powerpoint", "slides", "investor"],
    shortDescription: "Ten slides for a ten-minute pitch, each with a short prompt and room for one idea.",
    description: `Ten slides, one idea each: the problem, the answer, how it works, who pays, growth, others in the space, the team, the plan and the ask.\n\nWhat is inside: one PPTX file with 10 widescreen slides and one editable growth chart. The numbers in the chart are placeholders.\n\nThe design stays out of the way, so it is easy to add your own colours and logo.\n\nOpens in PowerPoint, Keynote, Google Slides and LibreOffice.`,
  },
  {
    name: "CSS Grid by Example",
    file: "css-grid-by-example.pdf",
    seller: "kagoj",
    category: "E-books",
    price: 11,
    images: 2,
    tags: ["css", "grid", "ebook", "frontend", "learning"],
    shortDescription: "A nine-page guide to six layouts you will use again and again, with code to copy.",
    description: `A short, practical guide to CSS Grid. Each chapter shows one layout, the code for it and the reason it works.\n\nLayouts: equal columns, columns that count themselves, sidebar and content, one large and two small, text with full-width pictures, and cards with matching rows.\n\nWhat is inside: one PDF with 9 pages, about the size of an A5 book.\n\nYou should already know basic HTML and CSS.`,
  },
  {
    name: "Pricing Your Digital Product",
    file: "pricing-digital-products.pdf",
    seller: "kagoj",
    category: "E-books",
    price: 13,
    discountPrice: 9,
    images: 2,
    tags: ["pricing", "ebook", "workbook", "creators", "business"],
    shortDescription: "A seven-page workbook that helps you find a fair price for a file you made.",
    description: `A workbook for people who sell files and are not sure what to charge.\n\nIt covers the buyer, a fair range, fees, discounts and how to test a price. There is a table to track your results and a one-page checklist.\n\nWhat is inside: one PDF with 7 pages, about the size of an A5 book. It prints well.\n\nThe numbers are examples to show the method, not advice on what you will earn.`,
  },
];

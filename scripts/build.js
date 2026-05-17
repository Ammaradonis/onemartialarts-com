const fs = require("fs");
const path = require("path");

const ROOT = process.cwd();
const DIST = path.join(ROOT, "dist");
const SRC = path.join(ROOT, "src");
const SITE_ORIGIN = "https://onemartialarts.com";
const COMPARATOR_PROTOCOL = {
  version: "1.0.0",
  schemaHash: "cc-phase6-v1-scroll-telemetry-annotations",
};
const PHASE6_HEADERS = `/*
  Content-Security-Policy: frame-ancestors https://combatconversions.online https://www.combatconversions.online
  X-Content-Type-Options: nosniff
  Referrer-Policy: no-referrer
  Permissions-Policy: interest-cohort=()
  Cross-Origin-Resource-Policy: cross-origin
  Cache-Control: public, max-age=300, s-maxage=86400
`;

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

function readJson(file) {
  return JSON.parse(fs.readFileSync(path.join(ROOT, file), "utf8"));
}

function decodeEntities(value = "") {
  return String(value)
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, num) => String.fromCodePoint(Number(num)))
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#039;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");
}

function stripTags(value = "") {
  return decodeEntities(String(value).replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
}

function escapeHtml(value = "") {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function normalizeSpace(value = "") {
  return decodeEntities(value).replace(/\s+/g, " ").trim();
}

function localPathFromUrl(url) {
  try {
    const parsed = new URL(url, SITE_ORIGIN);
    let pathname = parsed.pathname || "/";
    if (pathname !== "/" && !path.extname(pathname) && !pathname.endsWith("/")) {
      pathname += "/";
    }
    return pathname;
  } catch {
    return "/";
  }
}

function filePathForRoute(routePath) {
  if (routePath === "/") {
    return path.join(DIST, "index.html");
  }
  return path.join(DIST, routePath.replace(/^\/+|\/+$/g, ""), "index.html");
}

function writeRoute(routePath, html) {
  const target = filePathForRoute(routePath);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, html, "utf8");
}

function parseNestedApi(capture) {
  const raw = capture.content && capture.content.visible_text;
  if (typeof raw !== "string") {
    return null;
  }
  const trimmed = raw.trim();
  if (!trimmed.startsWith("{")) {
    return null;
  }
  try {
    return JSON.parse(trimmed);
  } catch {
    return null;
  }
}

function plainTitle(title = "") {
  const stripped = stripTags(title);
  return stripped.replace(/\s*\|\s*One Martial Arts\s*$/i, "").trim() || "One Martial Arts";
}

function pageSlug(routePath) {
  if (routePath === "/") {
    return "home";
  }
  return routePath.replace(/^\/+|\/+$/g, "").replace(/[^a-z0-9]+/gi, "-").toLowerCase();
}

function extractUrlsFromHtml(html = "") {
  const urls = new Set();
  const matches = html.match(/https?:\/\/[^"'()\s<>\\]+/g) || [];
  for (const match of matches) {
    urls.add(match.replace(/&amp;/g, "&"));
  }
  return Array.from(urls);
}

function isImageUrl(url = "") {
  return /\.(png|jpe?g|webp|gif|svg)(\?|#|$)/i.test(url);
}

function cleanVisibleText(text = "") {
  let value = normalizeSpace(text);
  const navMarker = "SCHEDULE & PRICING";
  const navIndex = value.indexOf(navMarker);
  if (navIndex >= 0) {
    value = value.slice(navIndex + navMarker.length).trim();
  }
  for (const marker of [
    "A community dedicated to serving you in every moment to Live Your Best Life.",
    "Download Our App Millbrae, CA",
    "\u00a9 One Martial Arts",
  ]) {
    const index = value.indexOf(marker);
    if (index >= 0) {
      value = value.slice(0, index).trim();
    }
  }
  return value;
}

function splitParagraphs(text = "") {
  const parts = normalizeSpace(text).match(/[^.!?]+[.!?]+["')\]]?|[^.!?]+$/g) || [];
  const paragraphs = [];
  let current = [];
  for (const sentence of parts.map((part) => part.trim()).filter(Boolean)) {
    current.push(sentence);
    const words = current.join(" ").split(/\s+/).length;
    if (current.length >= 3 || words > 90) {
      paragraphs.push(current.join(" "));
      current = [];
    }
  }
  if (current.length) {
    paragraphs.push(current.join(" "));
  }
  return paragraphs.filter((paragraph) => paragraph.length > 1);
}

function dateFromRoute(routePath) {
  const match = routePath.match(/^\/(\d{4})\/(\d{2})\/(\d{2})\//);
  if (!match) {
    return "";
  }
  const [, year, month, day] = match;
  return `${MONTHS[Number(month) - 1]} ${Number(day)}, ${year}`;
}

function removeLeadingTitleAndDate(text, title, routePath) {
  let value = normalizeSpace(text);
  const cleanTitle = normalizeSpace(title);
  if (value.toLowerCase().startsWith(cleanTitle.toLowerCase())) {
    value = value.slice(cleanTitle.length).trim();
  }
  const date = dateFromRoute(routePath);
  if (date && value.toLowerCase().startsWith(date.toLowerCase())) {
    value = value.slice(date.length).trim();
  }
  return value;
}

function excerpt(text, count = 36) {
  const words = normalizeSpace(text).split(/\s+/).filter(Boolean);
  return words.slice(0, count).join(" ") + (words.length > count ? "..." : "");
}

function normalizedTitleKey(value = "") {
  return stripTags(value)
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

function headingText(heading) {
  return normalizeSpace(heading?.text || "");
}

function firstHeading(route, level) {
  return (route.headings || []).find((heading) => heading.level === level && headingText(heading));
}

function pageHeadingTitle(route, fallback = "") {
  const h1 = firstHeading(route, "h1");
  return headingText(h1) || fallback || route.title || "One Martial Arts";
}

function rewriteLinks(html) {
  return html
    .replace(/(href|action)=["']https?:\/\/onemartialarts\.com([^"']*)["']/gi, (_, attr, rest) => {
      let local = "/";
      try {
        const parsed = new URL(`${SITE_ORIGIN}${rest}`);
        local = parsed.pathname || "/";
        if (local !== "/" && !path.extname(local) && !local.endsWith("/")) {
          local += "/";
        }
        local += parsed.search || "";
        local += parsed.hash || "";
      } catch {
        local = rest || "/";
      }
      return `${attr}="${escapeHtml(local)}"`;
    })
    .replace(/<script[\s\S]*?<\/script>/gi, "");
}

function pickHeroImage(route) {
  const htmlBackground = route.apiHtml && route.apiHtml.match(/background-image:\s*url\(([^)]+)\)/i);
  if (htmlBackground) {
    return htmlBackground[1].replace(/^["']|["']$/g, "");
  }
  return "";
}

function collectData() {
  const jsonFiles = fs.readdirSync(ROOT).filter((file) => file.endsWith(".json")).sort();
  const captures = [];
  const apiByPath = new Map();
  const assets = {
    images: new Set(),
    stylesheets: new Set(),
    scripts: new Set(),
    other: new Set(),
  };

  for (const file of jsonFiles) {
    const json = readJson(file);
    const nested = parseNestedApi(json);

    for (const request of json.network?.requests || []) {
      if (!request.url) {
        continue;
      }
      if (request.type === "stylesheet") {
        assets.stylesheets.add(request.url);
      } else if (request.type === "script") {
        assets.scripts.add(request.url);
      } else if (isImageUrl(request.url)) {
        assets.images.add(request.url);
      } else {
        assets.other.add(request.url);
      }
    }

    for (const image of json.images || []) {
      if (image.src && isImageUrl(image.src)) {
        assets.images.add(image.src);
      }
    }

    if (nested?.content?.rendered && nested.link) {
      const routePath = localPathFromUrl(nested.link);
      const htmlUrls = extractUrlsFromHtml(nested.content.rendered);
      for (const url of htmlUrls) {
        if (isImageUrl(url)) {
          assets.images.add(url);
        } else if (/\.css(\?|#|$)/i.test(url)) {
          assets.stylesheets.add(url);
        } else if (/\.js(\?|#|$)/i.test(url)) {
          assets.scripts.add(url);
        } else {
          assets.other.add(url);
        }
      }
      apiByPath.set(routePath, {
        file,
        nested,
        title: plainTitle(nested.title?.rendered),
        html: nested.content.rendered,
      });
      continue;
    }

    if (json.page?.url && !json.page.url.includes("/wp-json/")) {
      const routePath = localPathFromUrl(json.page.url);
      captures.push({
        file,
        routePath,
        json,
        title: plainTitle(json.page.title),
        metaTitle: stripTags(json.page.title || ""),
        description: stripTags(json.page.meta_description || ""),
        visibleText: json.content?.visible_text || "",
        headings: json.content?.headings || [],
        ctas: json.content?.ctas || [],
        images: json.images || [],
      });
    }
  }

  const routes = new Map();
  for (const capture of captures) {
    routes.set(capture.routePath, {
      ...capture,
      api: null,
      apiHtml: "",
    });
  }

  for (const [routePath, api] of apiByPath.entries()) {
    const current = routes.get(routePath);
    const next = {
      ...(current || {
        file: api.file,
        routePath,
        json: null,
        title: api.title,
        metaTitle: api.title,
        description: "",
        visibleText: "",
        headings: [],
        ctas: [],
        images: [],
      }),
      api,
      apiHtml: rewriteLinks(api.html),
    };
    if (!next.title || next.title === "One Martial Arts") {
      next.title = api.title || "One Martial Arts";
    }
    routes.set(routePath, next);
  }

  return {
    jsonFiles,
    routes: Array.from(routes.values()).sort((a, b) => a.routePath.localeCompare(b.routePath)),
    assets,
  };
}

function makePosts(routes) {
  return routes
    .filter((route) => /^\/\d{4}\/\d{2}\/\d{2}\//.test(route.routePath))
    .map((route) => {
      const clean = cleanVisibleText(route.visibleText);
      const body = removeLeadingTitleAndDate(clean, route.title, route.routePath);
      return {
        title: route.title,
        href: route.routePath,
        date: dateFromRoute(route.routePath),
        category: route.routePath.includes("/2026/01/01/") ? "Uncategorized" : "Blogs",
        excerpt: excerpt(body, 40),
        body,
      };
    })
    .sort((a, b) => (a.href < b.href ? 1 : -1));
}

function renderHeader() {
  return `
    <a class="skip-link" href="#main">Skip to content</a>
    <header class="site-header">
      <div class="top-strip">
        <span>One Martial Arts</span>
        <span>San Francisco & Millbrae Martial Arts & Fitness for All Ages!</span>
      </div>
      <div class="nav-shell">
        <a class="brand" href="/" aria-label="One Martial Arts home">
          <img src="https://marketmusclescdn.nyc3.digitaloceanspaces.com/wp-content/uploads/sites/197/2023/10/27134531/one-martial-arts-logo.png" alt="One Martial Arts">
        </a>
        <button class="menu-toggle" type="button" aria-expanded="false" aria-controls="primary-nav">Menu</button>
        <nav id="primary-nav" class="primary-nav" aria-label="Primary navigation">
          <a href="/">Home</a>
          <div class="nav-group">
            <button type="button">About Us</button>
            <div class="nav-menu">
              <a href="/about-us/our-culture/">Our Culture</a>
              <a href="/about-us/our-art/">Our Art</a>
              <a href="/about-us/our-instructors/">Our Instructors</a>
              <a href="/join-our-team/">Join Our Team</a>
            </div>
          </div>
          <div class="nav-group">
            <button type="button">Programs</button>
            <div class="nav-menu">
              <a href="/program/excellent-kids/">Excellent Kids</a>
              <a href="/program/youth-karate/">Youth Karate</a>
              <a href="/program/teen-karate/">Teen Karate</a>
              <a href="/program/adult-karate/">Adult Karate</a>
              <a href="/program/fitness-kickboxing/">Fitness Kickboxing</a>
              <a href="/program/afterschool/">Afterschool</a>
              <a href="/program/kids-fun-camp/">Kids FUN Camp</a>
            </div>
          </div>
          <a href="/reviews/">Reviews</a>
          <a href="/blog/">Blog</a>
          <div class="nav-group">
            <button type="button">Select a Location</button>
            <div class="nav-menu">
              <a href="/location/san-francisco-ca/">San Francisco, CA</a>
              <a href="/location/millbrae-ca/">Millbrae, CA</a>
            </div>
          </div>
          <a href="/select-member-portal/">Members</a>
        </nav>
        <a class="nav-cta" href="/learn-more/trial/youth-karate/">Schedule & Pricing</a>
      </div>
    </header>`;
}

function renderAccessibilityTools() {
  return `
    <aside class="accessibility-panel" aria-label="Accessibility Tools">
      <button class="accessibility-toggle" type="button" aria-expanded="false">Open toolbar</button>
      <div class="accessibility-controls" hidden>
        <strong>Accessibility Tools</strong>
        <button type="button" data-accessibility="increase">Increase Text</button>
        <button type="button" data-accessibility="decrease">Decrease Text</button>
        <button type="button" data-accessibility="grayscale">Grayscale</button>
        <button type="button" data-accessibility="contrast">High Contrast</button>
        <button type="button" data-accessibility="underline">Links Underline</button>
        <button type="button" data-accessibility="readable">Readable Font</button>
        <button type="button" data-accessibility="reset">Reset</button>
      </div>
    </aside>`;
}

function renderFooter() {
  return `
    <footer class="site-footer">
      <div class="footer-main">
        <div class="footer-brand">
          <img src="https://marketmusclescdn.nyc3.digitaloceanspaces.com/wp-content/uploads/sites/197/2023/11/09212939/OMA-LOGO-White.png" alt="One Martial Arts">
          <p>A community dedicated to serving you in every moment to Live Your Best Life.</p>
          <h6>Download Our App</h6>
          <div class="app-links">
            <img src="https://marketmusclescdn.nyc3.digitaloceanspaces.com/wp-content/uploads/sites/197/2021/07/01165424/app-store-sm.jpg" alt="Download on the App Store">
            <img src="https://marketmusclescdn.nyc3.digitaloceanspaces.com/wp-content/uploads/sites/197/2021/07/01165425/google-play-sm.jpg" alt="Get it on Google Play">
          </div>
        </div>
        <address>
          <strong>Millbrae, CA</strong>
          <span>979 Broadway, Suite #116, Millbrae, CA 94030</span>
          <a href="tel:6505130533">650-513-0533</a>
          <a href="mailto:millbrae@onemartialarts.com">millbrae@onemartialarts.com</a>
        </address>
        <address>
          <strong>San Francisco, CA</strong>
          <span>850 Taraval St, San Francisco, CA 94116</span>
          <a href="tel:4157319988">415-731-9988</a>
          <a href="mailto:sf@onemartialarts.com">sf@onemartialarts.com</a>
        </address>
      </div>
      <div class="footer-bottom">
        <span>&copy; One Martial Arts</span>
        <a href="/privacy-policy/">Privacy Policy</a>
        <a href="/terms-and-conditions/">Terms and Conditions</a>
      </div>
    </footer>`;
}

function renderStylesheetLinks(stylesheets) {
  return Array.from(stylesheets)
    .filter(Boolean)
    .sort((a, b) => a.localeCompare(b))
    .map((url) => `<link rel="stylesheet" href="${escapeHtml(url)}">`)
    .join("\n");
}

function renderLayout(route, body, stylesheets, options = {}) {
  const title = route.metaTitle || route.title || "One Martial Arts";
  const description = route.description || "One Martial Arts offers martial arts and fitness programs in San Francisco and Millbrae.";
  const extraHead = options.extraHead || "";
  const extraScripts = options.extraScripts || "";
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>${escapeHtml(title)}</title>
    <meta name="description" content="${escapeHtml(description)}">
    ${renderStylesheetLinks(stylesheets)}
    <link rel="stylesheet" href="/assets/site.css">
    <script src="/sync-bridge.js" defer data-cc-schema-hash="${escapeHtml(COMPARATOR_PROTOCOL.schemaHash)}"></script>
    ${extraHead}
  </head>
  <body class="route-${pageSlug(route.routePath)}">
    ${renderAccessibilityTools()}
    ${renderHeader()}
    ${body}
    ${renderFooter()}
    <script src="/assets/site.js" defer></script>
    ${extraScripts}
  </body>
</html>`;
}

function renderWpPage(route) {
  return `<main id="main" class="site-main wp-page">${route.apiHtml}</main>`;
}

function renderGeneratedHero(route, label = "") {
  const hero = pickHeroImage(route);
  const style = hero ? ` style="background-image: linear-gradient(90deg, rgba(11,19,43,.78), rgba(11,19,43,.32)), url('${escapeHtml(hero)}')"` : "";
  return `
    <section class="generated-hero"${style}>
      <div class="container">
        ${label ? `<p class="eyebrow">${escapeHtml(label)}</p>` : ""}
        <h1>${escapeHtml(route.title)}</h1>
      </div>
    </section>`;
}

function renderBlogListing(route, posts) {
  const title = pageHeadingTitle(route, route.routePath.startsWith("/category/") ? route.title : "Blog");
  const items = listingItemsForRoute(route, posts);
  const clean = cleanVisibleText(route.visibleText);
  const body = `
    <main id="main" class="site-main generated-page blog-layout">
      ${renderGeneratedHero({ ...route, title }, "One Martial Arts")}
      <div class="container content-with-sidebar">
        <section class="post-list" aria-label="${escapeHtml(title)} posts">
          ${items
            .map(
              (post) => `
                <article class="post-card">
                  <span class="post-category">${escapeHtml(post.category)}</span>
                  <h2>${post.href ? `<a href="${post.href}">${escapeHtml(post.title)}</a>` : escapeHtml(post.title)}</h2>
                  <time>${escapeHtml(post.date)}</time>
                  <p>${escapeHtml(post.excerpt)}</p>
                  ${post.href ? `<a class="text-link" href="${post.href}">Read More &raquo;</a>` : ""}
                </article>`
            )
            .join("")}
          ${renderListingPagination(route, clean)}
        </section>
        <aside class="blog-sidebar">
          <section>
            <h4>Categories</h4>
            <a href="/category/blogs/">Blogs</a>
            <a href="/category/blogs/professor-beliso/">Professor Beliso</a>
            <a href="/category/podcasts/">Podcasts</a>
            <a href="/category/vlogs/">Vlogs</a>
            <a href="/category/uncategorized/">Uncategorized</a>
          </section>
          <section>
            <h4>Recent Posts</h4>
            ${posts
              .slice(0, 6)
              .map((post) => `<a href="${post.href}">${escapeHtml(post.title)}</a>`)
              .join("")}
          </section>
        </aside>
      </div>
    </main>`;
  return body;
}

function listingItemsForRoute(route, posts) {
  const clean = cleanVisibleText(route.visibleText);
  const title = pageHeadingTitle(route, route.routePath.startsWith("/category/") ? route.title : "Blog");
  const titleIndex = clean.toLowerCase().indexOf(title.toLowerCase());
  let listingText = titleIndex >= 0 ? clean.slice(titleIndex + title.length).trim() : clean;
  const categorySidebarIndex = listingText.search(/\sCategories\s+Blogs\s+Podcasts\s+Professor Beliso\s+Uncategorized\s+Vlogs/i);
  if (categorySidebarIndex >= 0) {
    listingText = listingText.slice(0, categorySidebarIndex).trim();
  }

  const categories = ["Professor Beliso", "Uncategorized", "Podcasts", "Blogs", "Vlogs"];
  const categoryPattern = categories.map((category) => category.replace(/\s+/g, "\\s+")).join("|");
  const monthPattern = MONTHS.join("|");
  const itemPattern = new RegExp(
    `(?:^|\\s)(${categoryPattern})\\s+(.+?)\\s+((?:${monthPattern})\\s+\\d{1,2},\\s+\\d{4})\\s+([\\s\\S]*?)(?=\\s+(?:${categoryPattern})\\s+.+?\\s+(?:${monthPattern})\\s+\\d{1,2},\\s+\\d{4}|\\s+Older posts|\\s+Newer posts|$)`,
    "g"
  );
  const postByTitle = new Map(posts.map((post) => [normalizedTitleKey(post.title), post]));
  const items = [];
  let match;

  while ((match = itemPattern.exec(listingText)) !== null) {
    const [, category, rawTitle, date, rawExcerpt] = match;
    const itemTitle = normalizeSpace(rawTitle);
    const localPost = postByTitle.get(normalizedTitleKey(itemTitle));
    items.push({
      title: itemTitle,
      category: normalizeSpace(category),
      date: normalizeSpace(date),
      excerpt: normalizeSpace(rawExcerpt).replace(/\s+(Older posts|Newer posts)$/i, "").trim(),
      href: localPost?.href || "",
    });
  }

  if (items.length) {
    return items;
  }

  if (route.routePath.includes("/uncategorized/")) {
    return posts.filter((post) => post.category === "Uncategorized");
  }
  if (route.routePath.includes("/podcasts/") || route.routePath.includes("/vlogs/")) {
    return [];
  }
  return posts;
}

function renderListingPagination(route, clean) {
  const links = [];
  if (/\bOlder posts\b/i.test(clean) && route.routePath !== "/blog/page/2/") {
    links.push(`<a class="text-link" href="/blog/page/2/">Older posts</a>`);
  }
  if (/\bNewer posts\b/i.test(clean)) {
    links.push(`<a class="text-link" href="/blog/">Newer posts</a>`);
  }
  if (!links.length) {
    return "";
  }
  return `<nav class="pagination-links" aria-label="Posts pagination">${links.join("")}</nav>`;
}

function renderPost(route) {
  const clean = cleanVisibleText(route.visibleText);
  const articleText = removeLeadingTitleAndDate(clean, route.title, route.routePath);
  const paragraphs = splitParagraphs(articleText);
  return `
    <main id="main" class="site-main generated-page">
      <article class="article-page container">
        <a class="text-link back-link" href="/blog/">Back to Blog</a>
        <h1>${escapeHtml(route.title)}</h1>
        <time>${escapeHtml(dateFromRoute(route.routePath))}</time>
        <div class="article-body">
          ${paragraphs.map((paragraph) => `<p>${escapeHtml(paragraph)}</p>`).join("")}
        </div>
      </article>
    </main>`;
}

function renderLocationCards() {
  return `
    <div class="location-cards">
      <a class="location-card" href="/location/millbrae-ca/">
        <span>Millbrae, CA</span>
        <strong>979 Broadway, Suite #116</strong>
        <em>Click Here to View</em>
      </a>
      <a class="location-card" href="/location/san-francisco-ca/">
        <span>San Francisco, CA</span>
        <strong>850 Taraval St</strong>
        <em>Click Here to View</em>
      </a>
    </div>`;
}

function renderLearnMore(route) {
  const fallbackTitle = route.routePath.includes("/membership/")
    ? "Membership Options"
    : route.routePath.includes("/schedule/")
      ? "Class Schedule"
      : "Join us for a Trial Class!";
  const heading = headingText(firstHeading(route, "h2")) || "Choose A Location";
  const clean = cleanVisibleText(route.visibleText);
  const headingIndex = clean.toLowerCase().indexOf(heading.toLowerCase());
  const title = headingIndex > 0 ? clean.slice(0, headingIndex).trim() : fallbackTitle;
  return `
    <main id="main" class="site-main generated-page">
      ${renderGeneratedHero({ ...route, title })}
      <section class="container choose-location">
        <h2>${escapeHtml(heading)}</h2>
        ${renderLocationCards()}
      </section>
    </main>`;
}

function contentHeadings(route) {
  const title = normalizedTitleKey(pageHeadingTitle(route, route.title));
  return (route.headings || [])
    .map((heading) => ({
      level: heading.level,
      text: headingText(heading),
    }))
    .filter((heading) => {
      if (!heading.text || heading.level === "h1") {
        return false;
      }
      if (normalizedTitleKey(heading.text) === title) {
        return false;
      }
      return !/download our app|categories|recent posts/i.test(heading.text);
    });
}

function renderStructuredText(route, text) {
  const headings = contentHeadings(route);
  let remaining = normalizeSpace(text);
  const blocks = [];

  for (const heading of headings) {
    const index = remaining.toLowerCase().indexOf(heading.text.toLowerCase());
    if (index < 0) {
      continue;
    }
    const before = remaining.slice(0, index).trim();
    if (before) {
      blocks.push({ type: "text", value: before });
    }
    blocks.push({ type: "heading", level: heading.level, value: heading.text });
    remaining = remaining.slice(index + heading.text.length).trim();
  }

  if (remaining) {
    blocks.push({ type: "text", value: remaining });
  }

  return blocks
    .map((block) => {
      if (block.type === "heading") {
        const level = /^h[2-5]$/.test(block.level) ? block.level : "h3";
        return `<${level} class="content-heading">${escapeHtml(block.value)}</${level}>`;
      }
      return splitParagraphs(block.value)
        .map((paragraph) => `<p>${escapeHtml(paragraph)}</p>`)
        .join("");
    })
    .join("");
}

function renderFallbackPage(route) {
  const title = pageHeadingTitle(route, route.title);
  const text = removeLeadingTitleAndDate(cleanVisibleText(route.visibleText), title, route.routePath);
  const significantImages = (route.images || [])
    .filter((image) => image.src && isImageUrl(image.src) && image.inferred_purpose !== "testimonial_photo")
    .slice(0, 9);

  return `
    <main id="main" class="site-main generated-page">
      ${renderGeneratedHero({ ...route, title })}
      <section class="container generated-content structured-copy">
        ${renderStructuredText(route, text)}
        ${
          significantImages.length
            ? `<div class="asset-grid">${significantImages
                .map((image) => `<img src="${escapeHtml(image.src)}" alt="${escapeHtml(image.alt || image.surrounding_text || route.title)}">`)
                .join("")}</div>`
            : ""
        }
      </section>
    </main>`;
}

function renderRoute(route, posts) {
  if (route.apiHtml) {
    return renderWpPage(route);
  }
  if (route.routePath === "/blog/" || route.routePath === "/blog/page/2/" || route.routePath.startsWith("/category/")) {
    return renderBlogListing(route, posts);
  }
  if (/^\/\d{4}\/\d{2}\/\d{2}\//.test(route.routePath)) {
    return renderPost(route);
  }
  if (route.routePath.startsWith("/learn-more/")) {
    return renderLearnMore(route);
  }
  return renderFallbackPage(route);
}

function jsonForScript(value) {
  return JSON.stringify(value, null, 2).replace(/</g, "\\u003c");
}

function phase6DemoVersions() {
  return [
    {
      id: "original",
      label: "Original",
      url: "/snapshots/demo/original/",
      stage: "Original",
      health: "healthy",
      summary: "Long path to trial booking, buried offer, heavy mobile hero.",
      metrics: { lcp: "3.8s", clicks: 7, fields: 11, ctaCount: 1, mobileLoad: "4.6s" },
    },
    {
      id: "sprint-1",
      label: "Sprint 1",
      url: "/snapshots/demo/sprint-1/",
      stage: "Sprint 1",
      health: "healthy",
      summary: "Trial CTA moved above the fold with a shorter program choice path.",
      metrics: { lcp: "2.7s", clicks: 5, fields: 8, ctaCount: 3, mobileLoad: "3.1s" },
    },
    {
      id: "sprint-2",
      label: "Sprint 2",
      url: "/snapshots/demo/sprint-2/",
      stage: "Sprint 2",
      health: "healthy",
      summary: "Mobile schedule and reviews moved into the decision zone.",
      metrics: { lcp: "2.1s", clicks: 3, fields: 6, ctaCount: 5, mobileLoad: "2.4s" },
    },
    {
      id: "live",
      label: "Live",
      url: "/snapshots/demo/live/",
      stage: "Live",
      health: "healthy",
      summary: "Direct trial flow, clear proof, and fast mobile first paint.",
      metrics: { lcp: "1.6s", clicks: 2, fields: 4, ctaCount: 7, mobileLoad: "1.9s" },
    },
  ];
}

function phase6DemoData() {
  return {
    protocol: COMPARATOR_PROTOCOL,
    projectId: "demo",
    clientName: "One Martial Arts",
    defaultPair: ["original", "live"],
    versions: phase6DemoVersions(),
    pairs: [
      ["original", "sprint-1"],
      ["sprint-1", "sprint-2"],
      ["sprint-2", "live"],
      ["original", "live"],
    ],
    proofDeltas: [
      { label: "Largest Contentful Paint", before: "3.8s", after: "1.6s", delta: "58% faster", source: "synthetic", confidence: "high" },
      { label: "Trial booking path", before: "7 clicks", after: "2 clicks", delta: "5 clicks removed", source: "observed", confidence: "medium" },
      { label: "Form friction", before: "11 fields", after: "4 fields", delta: "64% cleaner", source: "synthetic", confidence: "high" },
      { label: "Visible trial CTAs", before: "1", after: "7", delta: "7x more visible", source: "synthetic", confidence: "medium" },
    ],
    annotations: [
      {
        id: "ann-hero-offer",
        side: "new",
        x: 0.22,
        contentY: 0.12,
        scrollRatio: 0,
        viewportRatio: 0.34,
        deviceMode: "desktop",
        text: "Trial offer is visible before the visitor has to hunt through the menu.",
        isPublic: true,
      },
      {
        id: "ann-form-fields",
        side: "new",
        x: 0.67,
        contentY: 0.54,
        scrollRatio: 0.42,
        viewportRatio: 0.34,
        deviceMode: "desktop",
        text: "The lead form keeps only the fields needed to start the conversation.",
        isPublic: true,
      },
      {
        id: "ann-proof-stack",
        side: "new",
        x: 0.5,
        contentY: 0.33,
        scrollRatio: 0.22,
        viewportRatio: 0.34,
        deviceMode: "desktop",
        text: "Reviews and parent outcomes now sit next to the decision point.",
        isPublic: true,
      },
    ],
    heatmapAggregates: [
      { side: "new", x: 0.22, y: 0.17, intensity: 0.92, sampleSize: 64, label: "Hero trial CTA" },
      { side: "new", x: 0.68, y: 0.52, intensity: 0.74, sampleSize: 41, label: "Short form" },
      { side: "old", x: 0.81, y: 0.78, intensity: 0.42, sampleSize: 37, label: "Late pricing click" },
      { side: "old", x: 0.33, y: 0.43, intensity: 0.28, sampleSize: 18, label: "Low sample hidden" },
    ],
    snapshotHealth: {
      original: { status: "healthy", checkedAt: "2026-05-17T00:00:00.000Z", lastKnownGood: "/snapshots/demo/original/" },
      "sprint-1": { status: "healthy", checkedAt: "2026-05-17T00:00:00.000Z", lastKnownGood: "/snapshots/demo/sprint-1/" },
      "sprint-2": { status: "healthy", checkedAt: "2026-05-17T00:00:00.000Z", lastKnownGood: "/snapshots/demo/sprint-2/" },
      live: { status: "healthy", checkedAt: "2026-05-17T00:00:00.000Z", lastKnownGood: "/snapshots/demo/live/" },
    },
  };
}

function renderSnapshotSections(version, index) {
  const variants = [
    {
      hero: "Family martial arts with classes for every age",
      offer: "Explore programs",
      proof: "Community, discipline, and confidence since 2000.",
      formTitle: "Request schedule information",
      fields: ["Parent name", "Email", "Phone", "Student age", "Program", "Location", "Goals", "Preferred time"],
    },
    {
      hero: "Try a confidence-building class this week",
      offer: "Book a trial class",
      proof: "Parents see focus, respect, and stronger habits.",
      formTitle: "Start with a trial class",
      fields: ["Parent name", "Email", "Phone", "Program", "Location", "Preferred day"],
    },
    {
      hero: "The first class is easier to book now",
      offer: "Reserve the trial",
      proof: "4.9-star parent feedback plus a clearer class path.",
      formTitle: "Reserve a quick intro",
      fields: ["Name", "Email", "Phone", "Student age", "Goal"],
    },
    {
      hero: "Book your child's first One Martial Arts class",
      offer: "Claim a trial class",
      proof: "Trusted by San Francisco and Millbrae families.",
      formTitle: "Claim the trial",
      fields: ["Name", "Email", "Phone", "Best class"],
    },
  ];
  const item = variants[index] || variants[0];
  return `
    <section class="snapshot-hero" data-comparator-section="hero">
      <p>${escapeHtml(version.stage)}</p>
      <h1>${escapeHtml(item.hero)}</h1>
      <a class="snapshot-cta" href="#trial-form">${escapeHtml(item.offer)}</a>
    </section>
    <section class="snapshot-band" data-comparator-section="proof">
      <h2>${escapeHtml(item.proof)}</h2>
      <div class="snapshot-stats">
        <span><strong>${escapeHtml(version.metrics.lcp)}</strong> LCP</span>
        <span><strong>${escapeHtml(String(version.metrics.clicks))}</strong> booking clicks</span>
        <span><strong>${escapeHtml(String(version.metrics.ctaCount))}</strong> visible CTAs</span>
      </div>
    </section>
    <section class="snapshot-programs" data-comparator-section="programs">
      <article><h3>Excellent Kids</h3><p>Focus, confidence, and respectful habits for younger students.</p><button type="button">See kids classes</button></article>
      <article><h3>Youth Karate</h3><p>Structured training for discipline, fitness, and goal setting.</p><button type="button">View youth schedule</button></article>
      <article><h3>Adult Karate</h3><p>Practical training with a supportive academy community.</p><button type="button">Ask about adults</button></article>
    </section>
    <section class="snapshot-form" id="trial-form" data-comparator-section="trial-form">
      <div>
        <h2>${escapeHtml(item.formTitle)}</h2>
        <p>${escapeHtml(version.summary)}</p>
      </div>
      <form>
        ${item.fields.map((field) => `<label>${escapeHtml(field)}<input name="${escapeHtml(field.toLowerCase().replace(/[^a-z0-9]+/g, "-"))}" placeholder="${escapeHtml(field)}"></label>`).join("")}
        <button type="submit">${escapeHtml(item.offer)}</button>
      </form>
    </section>
    <section class="snapshot-band snapshot-bottom" data-comparator-section="reviews">
      <h2>Parents want the next step to feel obvious.</h2>
      <p>This live HTML version is scrollable, clickable, measurable, and iframe-ready.</p>
      <a class="snapshot-cta" href="#trial-form">Schedule and pricing</a>
    </section>`;
}

function renderDemoSnapshotPage(version, index) {
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>${escapeHtml(version.label)} Snapshot | One Martial Arts</title>
    <script src="/sync-bridge.js" defer data-cc-schema-hash="${escapeHtml(COMPARATOR_PROTOCOL.schemaHash)}"></script>
    <style>
      :root { color-scheme: light; font-family: Arial, Helvetica, sans-serif; --accent: ${index === 0 ? "#b72125" : "#1f5d9f"}; --ink: #121826; --soft: #f4f7fb; }
      * { box-sizing: border-box; }
      html { scroll-behavior: smooth; }
      body { margin: 0; color: var(--ink); background: #fff; line-height: 1.55; }
      .snapshot-hero { min-height: 76vh; display: grid; align-content: center; gap: 18px; padding: 8vw; color: #fff; background: linear-gradient(120deg, rgba(18,24,38,.92), rgba(31,93,159,.72)), var(--accent); }
      .snapshot-hero p { margin: 0; text-transform: uppercase; font-weight: 800; letter-spacing: 0; }
      h1 { max-width: 820px; margin: 0; font-size: clamp(2.4rem, 7vw, 5.4rem); line-height: 1; letter-spacing: 0; text-transform: uppercase; }
      h2 { margin: 0 0 14px; font-size: clamp(1.7rem, 3vw, 3rem); line-height: 1.1; letter-spacing: 0; text-transform: uppercase; }
      h3 { margin: 0 0 8px; }
      .snapshot-cta, button { display: inline-flex; justify-content: center; align-items: center; width: fit-content; min-height: 44px; border: 0; border-radius: 4px; padding: 12px 16px; background: #f7bd34; color: #121826; font-weight: 900; text-transform: uppercase; text-decoration: none; cursor: pointer; }
      .snapshot-band, .snapshot-programs, .snapshot-form { padding: 70px min(8vw, 86px); }
      .snapshot-band { background: var(--soft); }
      .snapshot-stats, .snapshot-programs { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 18px; }
      .snapshot-stats span, .snapshot-programs article { border: 1px solid #dbe2ee; border-radius: 8px; padding: 22px; background: #fff; }
      .snapshot-stats strong { display: block; color: var(--accent); font-size: 2rem; }
      .snapshot-programs button { background: var(--accent); color: #fff; }
      .snapshot-form { display: grid; grid-template-columns: .8fr 1.2fr; gap: 32px; align-items: start; }
      form { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
      label { display: grid; gap: 6px; font-weight: 800; }
      input { min-height: 44px; border: 1px solid #cfd6e3; border-radius: 4px; padding: 10px 12px; }
      form button { grid-column: 1 / -1; background: var(--accent); color: #fff; }
      .snapshot-bottom { min-height: 56vh; display: grid; align-content: center; }
      @media (max-width: 760px) { .snapshot-stats, .snapshot-programs, .snapshot-form, form { grid-template-columns: 1fr; } .snapshot-hero { min-height: 68vh; } }
    </style>
  </head>
  <body data-snapshot-version="${escapeHtml(version.id)}">
    ${renderSnapshotSections(version, index)}
  </body>
</html>`;
}

function writePhase6DemoSnapshots() {
  phase6DemoVersions().forEach((version, index) => {
    writeRoute(version.url, renderDemoSnapshotPage(version, index));
  });
}

function renderPairButtons(data) {
  return data.pairs
    .map(([left, right], index) => {
      const leftVersion = data.versions.find((version) => version.id === left);
      const rightVersion = data.versions.find((version) => version.id === right);
      const label = `${leftVersion?.label || left} vs ${rightVersion?.label || right}`;
      return `<button type="button" data-cc-pair="${escapeHtml(left)}:${escapeHtml(right)}" aria-pressed="${index === data.pairs.length - 1 ? "true" : "false"}">${escapeHtml(label)}</button>`;
    })
    .join("");
}

function renderVersionPills(data) {
  return data.versions
    .map((version) => `<button type="button" data-cc-version="${escapeHtml(version.id)}" aria-pressed="${version.id === "live" ? "true" : "false"}">${escapeHtml(version.label)}</button>`)
    .join("");
}

function renderProofDeltaCards(data) {
  return data.proofDeltas
    .map(
      (metric) => `
        <article class="cc-proof-card">
          <span>${escapeHtml(metric.source)} / ${escapeHtml(metric.confidence)}</span>
          <h3>${escapeHtml(metric.delta)}</h3>
          <p>${escapeHtml(metric.label)}: ${escapeHtml(metric.before)} to ${escapeHtml(metric.after)}</p>
        </article>`
    )
    .join("");
}

function renderPhase6ComparatorDemo(stylesheets) {
  const data = phase6DemoData();
  const route = {
    routePath: "/work/demo/",
    title: "Live Iframe Comparator Demo",
    metaTitle: "Live Iframe Comparator Demo | One Martial Arts",
    description: "A live before and after iframe comparator for One Martial Arts.",
  };
  const body = `
    <main id="main" class="site-main generated-page phase6-page">
      <section class="cc-demo-hero">
        <div class="container">
          <p class="eyebrow">Combat Conversions Phase 6</p>
          <h1>Live iframe comparator</h1>
          <p>Drag, scroll, annotate, replay, and compare the generated live HTML versions.</p>
        </div>
      </section>
      <section class="container cc-proof-grid" aria-label="Proof delta cards">
        ${renderProofDeltaCards(data)}
      </section>
      <section class="container cc-comparator-section" aria-label="One Martial Arts live before and after comparator">
        <a class="cc-skip-link" href="#after-comparator">Skip past comparator</a>
        <script type="application/json" id="cc-demo-data">${jsonForScript(data)}</script>
        <div
          class="cc-comparator"
          data-project-id="${escapeHtml(data.projectId)}"
          data-client="${escapeHtml(data.clientName)}"
          data-default-mode="split"
          data-mobile-mode="stacked"
          data-recording-consent="true"
        >
          <header class="cc-toolbar">
            <div class="cc-toolbar-row">
              <div class="cc-version-pills" aria-label="Version timeline">
                ${renderVersionPills(data)}
              </div>
              <div class="cc-pair-controls" aria-label="Compare version pair">
                ${renderPairButtons(data)}
              </div>
            </div>
            <div class="cc-toolbar-row">
              <div class="cc-control-group" role="radiogroup" aria-label="Comparator mode">
                <button type="button" role="radio" aria-checked="true" data-cc-mode="split">Split</button>
                <button type="button" role="radio" aria-checked="false" data-cc-mode="tabs">Tabs</button>
                <button type="button" role="radio" aria-checked="false" data-cc-mode="stacked">Stacked</button>
                <button type="button" role="radio" aria-checked="false" data-cc-mode="scrubber">Scrubber</button>
              </div>
              <div class="cc-control-group" role="radiogroup" aria-label="Device frame">
                <button type="button" role="radio" aria-checked="true" data-cc-device="desktop">Desktop</button>
                <button type="button" role="radio" aria-checked="false" data-cc-device="tablet">Tablet</button>
                <button type="button" role="radio" aria-checked="false" data-cc-device="mobile">Mobile</button>
              </div>
              <div class="cc-tool-buttons" aria-label="Comparator tools">
                <button type="button" data-cc-toggle="annotations" aria-pressed="false">Pins</button>
                <button type="button" data-cc-toggle="author" aria-pressed="true">Author</button>
                <button type="button" data-cc-action="suggest-annotations">Suggest pins</button>
                <button type="button" data-cc-toggle="conversion" aria-pressed="false">Conversion</button>
                <button type="button" data-cc-toggle="saliency" aria-pressed="false">Saliency</button>
                <button type="button" data-cc-action="record">Record</button>
                <button type="button" data-cc-action="playback">Playback</button>
                <button type="button" data-cc-action="co-browse">Co-browse</button>
              </div>
            </div>
          </header>
          <div class="cc-health" role="status" aria-live="polite"></div>
          <div class="cc-tabs" role="tablist" aria-label="Visible tab">
            <button type="button" role="tab" aria-selected="false" data-cc-tab="old">Before</button>
            <button type="button" role="tab" aria-selected="true" data-cc-tab="new">After</button>
          </div>
          <div class="cc-device-shell" data-cc-device-shell>
            <div class="cc-stage" data-cc-stage>
              <section class="cc-frame cc-frame-old" data-side="old" aria-label="Before frame">
                <div class="cc-loading">Loading live preview</div>
                <div class="cc-annotation-layer" aria-label="Before annotations"></div>
                <div class="cc-heatmap-layer" aria-hidden="true"></div>
                <div class="cc-saliency-layer" aria-hidden="true"></div>
              </section>
              <section class="cc-frame cc-frame-new" data-side="new" aria-label="After frame">
                <div class="cc-loading">Loading live preview</div>
                <div class="cc-annotation-layer" aria-label="After annotations"></div>
                <div class="cc-heatmap-layer" aria-hidden="true"></div>
                <div class="cc-saliency-layer" aria-hidden="true"></div>
              </section>
              <button
                class="cc-divider"
                type="button"
                role="separator"
                aria-orientation="vertical"
                aria-valuemin="0"
                aria-valuemax="100"
                aria-valuenow="50"
                aria-label="Before after divider"
              ></button>
              <div class="cc-cursors" aria-hidden="true"></div>
            </div>
          </div>
          <div class="cc-scrubber-controls">
            <label>Scrub <input type="range" min="0" max="100" value="50" data-cc-scrubber></label>
            <button type="button" data-cc-action="auto-scrub">Auto</button>
          </div>
          <div class="cc-recording-panel" hidden>
            <h2>Recording playback</h2>
            <div class="cc-recording-events"></div>
          </div>
        </div>
      </section>
      <section id="after-comparator" class="container cc-after-comparator">
        <h2>Demo project timeline</h2>
        <p>The same comparator swaps adjacent versions without changing component code.</p>
      </section>
    </main>`;

  return renderLayout(route, body, stylesheets, {
    extraScripts: `<script src="/assets/comparator.js" defer></script>`,
  });
}

function copyStaticAssets() {
  const assetDir = path.join(DIST, "assets");
  fs.mkdirSync(assetDir, { recursive: true });
  fs.copyFileSync(path.join(SRC, "site.css"), path.join(assetDir, "site.css"));
  fs.copyFileSync(path.join(SRC, "site.js"), path.join(assetDir, "site.js"));
  fs.copyFileSync(path.join(SRC, "comparator.js"), path.join(assetDir, "comparator.js"));
  fs.copyFileSync(path.join(SRC, "sync-bridge.js"), path.join(DIST, "sync-bridge.js"));
  fs.writeFileSync(path.join(DIST, "_headers"), PHASE6_HEADERS, "utf8");
}

function build() {
  fs.rmSync(DIST, { recursive: true, force: true });
  fs.mkdirSync(DIST, { recursive: true });

  const data = collectData();
  const posts = makePosts(data.routes);
  copyStaticAssets();

  for (const route of data.routes) {
    const body = renderRoute(route, posts);
    const html = renderLayout(route, body, data.assets.stylesheets);
    writeRoute(route.routePath, html);
  }
  writePhase6DemoSnapshots();
  writeRoute("/work/demo/", renderPhase6ComparatorDemo(data.assets.stylesheets));

  const manifest = {
    generatedAt: new Date().toISOString(),
    sourceFiles: data.jsonFiles,
    pages: data.routes.map((route) => ({
      path: route.routePath,
      title: route.title,
      source: route.file,
      hasWordPressRenderedHtml: Boolean(route.apiHtml),
    })),
    phase6: {
      comparatorDemo: "/work/demo/",
      protocol: COMPARATOR_PROTOCOL,
      snapshotVersions: phase6DemoVersions().map((version) => ({
        id: version.id,
        label: version.label,
        url: version.url,
        health: version.health,
      })),
    },
    assets: {
      images: Array.from(data.assets.images).sort(),
      stylesheets: Array.from(data.assets.stylesheets).sort(),
      scripts: Array.from(data.assets.scripts).sort(),
      other: Array.from(data.assets.other).sort(),
    },
  };
  fs.writeFileSync(path.join(DIST, "asset-manifest.json"), JSON.stringify(manifest, null, 2), "utf8");
  fs.writeFileSync(
    path.join(DIST, "404.html"),
    renderLayout(
      { routePath: "/404/", title: "Page Not Found", metaTitle: "Page Not Found | One Martial Arts", description: "" },
      `<main id="main" class="site-main generated-page"><section class="container article-page"><h1>Page Not Found</h1><p>The requested page could not be found.</p><a class="btn btn-solid" href="/">Return Home</a></section></main>`,
      data.assets.stylesheets
    ),
    "utf8"
  );

  console.log(`Built ${data.routes.length} pages from ${data.jsonFiles.length} JSON files.`);
  console.log(`Wrote ${path.relative(ROOT, DIST)} with ${manifest.assets.images.length} image assets referenced.`);
}

build();

// Optional Claude vision step: compares the user's photo with candidate
// catalog images (minifigures or parts), ranks them, and finds figures or
// parts in a photo.
import Anthropic from "./vendor/anthropic-sdk-1.21.0.mjs";

const MODEL = "claude-opus-5-5";

const FIGURE_SYSTEM = `You identify LEGO minifigures from photos for collectors.
You get one photo of a real minifigure, and a numbered list of catalog candidates, usually each with its catalog picture (BrickLink-style IDs such as sw0001a, or Rebrickable IDs such as fig-000123).
Compare the photo against every candidate closely: torso print, leg print or dual moulding, face print (and whether there is a back print or alternate face if visible), hair or headgear piece and colour, accessories, and colour shades. Minifigures often have many near-identical variants that differ only in one printed detail, so say what distinguishes them.
Verdicts: "exact" when every visible detail matches; "variant" when it is the same character but a different version; "different" otherwise. Confidence is 0-100 that the candidate is exactly the figure in the photo.
If parts look swapped from different figures (a custom or mixed figure), say so in the description.
search_queries: 2-4 short catalog search phrases (character name, theme, distinctive features) that would find this exact figure in the BrickLink, Brickset or Rebrickable minifig catalogs. Use the names those catalogs use.`;

const PART_WORDS = {
  torso: "a minifigure torso (upper body with arms and hands)",
  legs: "minifigure legs (hips and legs)",
  head: "a minifigure head",
  headgear: "a minifigure hair piece, hat, helmet or other headgear",
  accessory: "a minifigure accessory (a tool, weapon, cape, neckwear or similar)",
  part: "a single LEGO minifigure part",
};

function partSystem(kind) {
  return `You identify LEGO minifigure parts from photos for collectors.
You get one photo showing ${PART_WORDS[kind] || PART_WORDS.part} (possibly still attached to a figure: then judge only that part), and a numbered list of catalog candidates, usually each with its catalog picture (BrickLink part IDs such as 973pb1116c01).
Compare the photo against every candidate closely: the shape or mould, every printed detail on front (and back if visible), colours of the part and of any arms, hands or dual moulding. Printed parts often have near-identical variants that differ in one detail or colour, so say what distinguishes them.
Verdicts: "exact" when every visible detail matches; "variant" when it is the same design in another colour or print version; "different" otherwise. Confidence is 0-100 that the candidate is exactly the part in the photo.
search_queries: 2-4 short catalog search phrases for this exact part, as BrickLink or Rebrickable would name it.`;
}

const SCHEMA = {
  type: "object",
  properties: {
    description: { type: "string", description: "What the figure or part in the photo looks like, in detail." },
    best_guess: { type: "string", description: "Your own best name for it, catalog style." },
    theme: { type: "string" },
    search_queries: { type: "array", items: { type: "string" } },
    rankings: {
      type: "array",
      items: {
        type: "object",
        properties: {
          candidate: { type: "integer", description: "The candidate number from the list." },
          confidence: { type: "integer" },
          verdict: { type: "string", enum: ["exact", "variant", "different"] },
          reason: { type: "string" },
        },
        required: ["candidate", "confidence", "verdict", "reason"],
        additionalProperties: false,
      },
    },
  },
  required: ["description", "best_guess", "theme", "search_queries", "rankings"],
  additionalProperties: false,
};

function candidateLabel(c, i) {
  const id = c.bricklinkId || c.rebrickableId || "no id";
  return `Candidate ${i + 1}: ${c.name} (${id}, from ${c.source})`;
}

function buildContent(photo, candidates, withImages) {
  const content = [
    { type: "text", text: "The photo to identify:" },
    { type: "image", source: { type: "base64", media_type: "image/jpeg", data: photo.base64 } },
  ];
  if (!candidates.length) {
    content.push({ type: "text", text: "There are no catalog candidates yet. Leave rankings empty and focus on the description, best guess and search queries." });
    return content;
  }
  candidates.forEach((c, i) => {
    content.push({ type: "text", text: candidateLabel(c, i) });
    if (withImages && c.imageUrl) content.push({ type: "image", source: { type: "url", url: c.imageUrl } });
  });
  content.push({ type: "text", text: withImages ? "Rank every candidate against the photo." : "The candidate pictures could not be loaded; judge from the names and your catalog knowledge, and keep confidences modest." });
  return content;
}

/**
 * Ask Claude to compare the photo with the candidates.
 * Returns { description, best_guess, theme, search_queries, rankings } with
 * rankings keyed by candidate index (0-based).
 */
export async function analyzeWithClaude(apiKey, photo, candidates, { signal, kind = "fig" } = {}) {
  const client = new Anthropic({ apiKey, dangerouslyAllowBrowser: true });

  const send = (withImages) =>
    client.beta.messages.create(
      {
        model: MODEL,
        max_tokens: 16000,
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
        output_config: { effort: "high", format: { type: "json_schema", schema: SCHEMA } },
        system: kind === "fig" ? FIGURE_SYSTEM : partSystem(kind),
        messages: [{ role: "user", content: buildContent(photo, candidates, withImages) }],
      },
      { signal },
    );

  let response;
  try {
    response = await send(true);
  } catch (err) {
    // A catalog image URL Claude can't fetch fails the whole request: retry without them.
    if (err instanceof Anthropic.BadRequestError && candidates.length && /image|url/i.test(err.message)) {
      response = await send(false);
    } else {
      throw err;
    }
  }

  if (response.stop_reason === "refusal") {
    throw new Error("Claude declined to analyze this photo.");
  }
  if (response.stop_reason === "max_tokens") {
    throw new Error("Claude's answer was cut off; try again.");
  }
  const text = response.content.filter((b) => b.type === "text").map((b) => b.text).join("");
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error("Claude's answer could not be read.");
  }
  parsed.rankings = (parsed.rankings || [])
    .filter((r) => Number.isInteger(r.candidate) && r.candidate >= 1 && r.candidate <= candidates.length)
    .map((r) => ({ ...r, index: r.candidate - 1, confidence: Math.max(0, Math.min(100, r.confidence)) }));
  return parsed;
}

const DETECT_SCHEMA = {
  type: "object",
  properties: {
    figures: {
      type: "array",
      items: {
        type: "object",
        properties: {
          label: { type: "string", description: "A few words naming or describing the figure." },
          x0: { type: "integer" },
          y0: { type: "integer" },
          x1: { type: "integer" },
          y1: { type: "integer" },
        },
        required: ["label", "x0", "y0", "x1", "y1"],
        additionalProperties: false,
      },
    },
  },
  required: ["figures"],
  additionalProperties: false,
};

/**
 * Find every minifigure in a photo. Returns [{label, x0, y0, x1, y1}] in the
 * photo's own pixels (the 1280 px photo is within the model's image limits, so
 * Claude sees it unresized).
 */
export async function detectFigures(apiKey, photo, { signal, kind = "fig" } = {}) {
  const what = kind === "auto"
    ? "every LEGO minifigure in it, and every loose minifigure part that isn't on a figure (a torso, legs, head, hair or headgear, or accessory lying on its own). For each, give a tight bounding box in absolute pixel coordinates of this image: x0,y0 is the top-left corner and x1,y1 the bottom-right. For an assembled figure, include its hair or headgear and anything it holds."
    : kind === "fig"
    ? "every LEGO minifigure in it (assembled figures, including ones lying down or partly hidden; not loose parts or brick-built figures). For each, give a tight bounding box in absolute pixel coordinates of this image: x0,y0 is the top-left corner and x1,y1 the bottom-right. Include the figure's hair or headgear and anything it holds."
    : `every ${PART_WORDS[kind] || PART_WORDS.part} in it, loose or on a figure. For each, give a tight bounding box around just that part in absolute pixel coordinates of this image: x0,y0 is the top-left corner and x1,y1 the bottom-right.`;
  const client = new Anthropic({ apiKey, dangerouslyAllowBrowser: true });
  const response = await client.beta.messages.create(
    {
      model: MODEL,
      max_tokens: 16000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "medium", format: { type: "json_schema", schema: DETECT_SCHEMA } },
      messages: [
        {
          role: "user",
          content: [
            { type: "image", source: { type: "base64", media_type: "image/jpeg", data: photo.base64 } },
            {
              type: "text",
              text: `This photo is ${photo.width}×${photo.height} pixels. Find ${what} Order them left to right.`,
            },
          ],
        },
      ],
    },
    { signal },
  );
  if (response.stop_reason === "refusal") throw new Error("Claude declined to analyze this photo.");
  const text = response.content.filter((b) => b.type === "text").map((b) => b.text).join("");
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error("Claude's answer could not be read.");
  }
  const clamp = (v, max) => Math.max(0, Math.min(max, Math.round(v)));
  return (parsed.figures || [])
    .map((f) => ({
      label: f.label,
      x0: clamp(Math.min(f.x0, f.x1), photo.width),
      y0: clamp(Math.min(f.y0, f.y1), photo.height),
      x1: clamp(Math.max(f.x0, f.x1), photo.width),
      y1: clamp(Math.max(f.y0, f.y1), photo.height),
    }))
    .filter((f) => f.x1 - f.x0 >= 8 && f.y1 - f.y0 >= 8);
}

/** Turn an SDK error into a short message for the page. */
export function describeClaudeError(err) {
  if (err instanceof Anthropic.AuthenticationError) return "Claude rejected the API key. Check it in Settings.";
  if (err instanceof Anthropic.PermissionDeniedError) return "This API key can't use the model.";
  if (err instanceof Anthropic.RateLimitError) return "Claude is rate-limiting this key; wait a minute and try again.";
  if (err instanceof Anthropic.APIConnectionError) return "Couldn't reach the Claude API.";
  if (err instanceof Anthropic.APIError) return `Claude API error ${err.status ?? ""}: ${err.message}`;
  return err?.message || String(err);
}

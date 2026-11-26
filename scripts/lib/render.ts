import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import hljs from "highlight.js";
import { Marked } from "marked";

import { FONTS_URL } from "#scripts/lib/fonts.ts";
import { escapeHtml } from "#scripts/lib/html.ts";
import { PAGE_STYLE_FILES } from "#scripts/lib/layout.ts";
import type { Block, Card, Figure, Lesson } from "#scripts/lib/lessons.ts";
import { PanelAction } from "#scripts/lib/panel.ts";
import { ASSETS_DIR } from "#scripts/lib/paths.ts";
import { escapeRegex } from "#scripts/lib/regex.ts";
import { EXERCISE_CARD_TITLE, type Quiz } from "#scripts/lib/schema.ts";

const CALLOUT_KINDS = {
  Why: "ok",
  "Not this": "danger",
  Trap: "warn"
};
function isCalloutLabel(label: string | undefined): label is keyof typeof CALLOUT_KINDS {
  return !!label && Object.hasOwn(CALLOUT_KINDS, label);
}

const CALLOUT_PATTERN = /^<p><strong>(Why|Not this|Trap):<\/strong>\s*/;
const HLJS_ALIASES: Record<string, string> = {
  ts: "typescript",
  py: "python",
  sh: "bash",
  js: "javascript"
};

function highlight({ text, lang }: { text: string; lang?: string }) {
  const language = HLJS_ALIASES[lang ?? ""] ?? lang ?? "";
  const isKnown = hljs.getLanguage(language) !== undefined;
  const body = isKnown ? hljs.highlight(text, { language }).value : escapeHtml(text);
  return `<pre><code class="hljs">${body}</code></pre>`;
}

const markdown = new Marked({
  renderer: {
    code: ({ text, lang }) =>
      highlight({
        text,
        lang: lang?.split(/\s+/)[0]
      }),
    blockquote(token) {
      const html = this.parser.parse(token.tokens);
      const match = CALLOUT_PATTERN.exec(html);
      if (!match) {
        return `<blockquote>${html}</blockquote>`;
      }

      const label = match[1];
      if (!isCalloutLabel(label)) {
        return `<blockquote>${html}</blockquote>`;
      }

      const body = html.replace(CALLOUT_PATTERN, `<p><strong>${label}:</strong> `);
      return `<aside class="callout" data-kind="${CALLOUT_KINDS[label]}">${body}</aside>`;
    }
  }
});

function renderTokens(tokens: Card["tokens"]) {
  return markdown.parser(tokens);
}

function renderFigure({ caption, svg }: Figure) {
  return `<figure class="figure">${svg}${caption ? `<figcaption class="caption">${escapeHtml(caption)}</figcaption>` : ""}</figure>`;
}

function renderQuiz({ quiz, id }: { quiz: Quiz; id: string }) {
  const options = quiz.options
    .map(
      (option, i) =>
        `<label data-correct="${i === quiz.answer}"><input type="radio" name="${id}"><span>${markdown.parseInline(option, { async: false })}</span></label>`
    )
    .join("");
  return `<fieldset class="quiz"><legend>Quick check</legend><p class="quiz-q">${markdown.parseInline(quiz.q, { async: false })}</p>${options}<p class="quiz-why">${markdown.parseInline(quiz.why, { async: false })}</p></fieldset>`;
}

function actionButton({
  action,
  label,
  isPrimary = false,
  isShownAfterPass = false
}: {
  action: string;
  label: string;
  isPrimary?: boolean;
  isShownAfterPass?: boolean;
}) {
  const variant = isPrimary ? ' data-variant="primary"' : "";
  const afterPass = isShownAfterPass ? " data-needs-pass" : "";
  return `<button class="btn"${variant}${afterPass} data-needs-host data-action="${action}">${label}</button>`;
}

function renderExerciseActions(lesson: Lesson) {
  return `<p class="actions">${actionButton({
    action: PanelAction.RUN_TESTS,
    label: "Run my tests",
    isPrimary: true
  })}${actionButton({
    action: PanelAction.NEXT_LESSON,
    label: "Next lesson",
    isPrimary: true,
    isShownAfterPass: true
  })}${actionButton({
    action: PanelAction.OPEN_EXERCISE,
    label: "Open my file"
  })}${actionButton({
    action: PanelAction.RESET_EXERCISE,
    label: "Reset"
  })}<span class="cli">bun run lesson test ${escapeHtml(lesson.id)}</span></p>`;
}

function renderReadingActions(lesson: Lesson) {
  return `<p class="actions">${actionButton({
    action: PanelAction.MARK_DONE,
    label: "Done - next lesson",
    isPrimary: true
  })}<span class="cli">bun run lesson done ${escapeHtml(lesson.id)}</span></p>`;
}

function renderBlock({ block, hintCounter, quizId }: { block: Block; hintCounter: { count: number }; quizId: string }) {
  if (block.kind === "tokens") {
    return renderTokens(block.tokens);
  }

  if (block.kind === "figure") {
    return renderFigure(block.figure);
  }

  if (block.kind === "quiz") {
    return renderQuiz({
      quiz: block.quiz,
      id: quizId
    });
  }

  hintCounter.count++;
  return `<details class="hint"><summary>Hint ${hintCounter.count}</summary><p>${markdown.parseInline(block.text, { async: false })}</p></details>`;
}

function linkExerciseFiles({ html, files }: { html: string; files: string[] }) {
  if (files.length === 0) {
    return html;
  }

  const names = files.map(file => escapeRegex(escapeHtml(file))).join("|");
  return html.replace(
    new RegExp(`<code>(${names})</code>`, "g"),
    (code, file: string) =>
      `<button class="file-link" data-needs-host data-action="${PanelAction.OPEN_FILE}" data-file="${file}">${code}</button>`
  );
}

function renderCard({ lesson, card, index }: { lesson: Lesson; card: Card; index: number }) {
  const isExercise = lesson.hasExercise && card.title === EXERCISE_CARD_TITLE;
  const isLastCard = index === lesson.cards.length - 1;
  const narrateAttributes = card.narrate
    ? ` data-narrate="${escapeHtml(card.narrate)}" data-narrate-title="${escapeHtml(card.title)}"`
    : "";
  const kind = isExercise ? ' data-kind="exercise"' : "";
  const hintCounter = { count: 0 };
  function renderBlockAt(block: Block, i: number) {
    return renderBlock({
      block,
      hintCounter,
      quizId: `quiz-${index}-${i}`
    });
  }
  const body = [...card.blocks.map(renderBlockAt), isExercise ? renderExerciseActions(lesson) : ""].join("\n");
  const isLastCardWithoutExercise = !lesson.hasExercise && isLastCard;
  const readingActions = isLastCardWithoutExercise ? renderReadingActions(lesson) : "";
  const linkedBody = lesson.hasExercise
    ? linkExerciseFiles({
        html: body,
        files: lesson.meta.files
      })
    : body;
  return `<section class="card chamfer"${kind}${narrateAttributes} id="card-${index + 1}"><h2 class="card-head">${escapeHtml(card.title)}</h2>\n${linkedBody}${readingActions}</section>`;
}

function renderSources(sources: string[]) {
  return sources.length === 0
    ? ""
    : `<section class="card chamfer sources"><h2 class="card-head">Sources</h2><ul>${sources
        .map(
          source =>
            `<li><a href="${escapeHtml(source)}" target="_blank" rel="noreferrer">${escapeHtml(source)}</a></li>`
        )
        .join("")}</ul></section>`;
}

const HOST_SCRIPT = `
const host = typeof acquireVsCodeApi === "function" ? acquireVsCodeApi() : null;
if (host) {
  document.documentElement.classList.add("has-host");
  document.addEventListener("click", e => {
    const elAction = e.target.closest("[data-action]");
    if (!elAction) return;
    const { action, file } = elAction.dataset;
    host.postMessage(file ? { action, file } : { action });
  });
}`;

function readAsset(name: string) {
  return readFileSync(resolve(ASSETS_DIR, name), "utf8");
}

export function renderLesson(lesson: Lesson) {
  const { meta } = lesson;
  const chips = [`${meta.minutes} min`, meta.lang === "none" ? "reading" : meta.lang, ...meta.roles]
    .map(label => `<span class="chip">${escapeHtml(label)}</span>`)
    .join("");
  function renderLessonCard(card: Card, index: number) {
    return renderCard({
      lesson,
      card,
      index
    });
  }
  const cards = lesson.cards.map(renderLessonCard).join("\n");
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(meta.title)}</title>
<link rel="stylesheet" href="${FONTS_URL}">
<style>${PAGE_STYLE_FILES.map(readAsset).join("\n")}</style>
</head>
<body>
<main class="page" data-lesson="${escapeHtml(lesson.id)}">
<header class="lesson-head"><p class="meta">${escapeHtml(lesson.track)} / ${escapeHtml(lesson.slug)}</p><h1>${escapeHtml(meta.title)}</h1><p class="meta">${chips}</p></header>
${cards}
${renderSources(meta.sources)}
</main>
<script>${HOST_SCRIPT}</script>
</body>
</html>
`;
}

#!/usr/bin/env node
// Validates every learning-content file against the formats in learning-content/README.md.
// Usage: node learning-content/tools/validate.mjs [--allow-missing] [file ...]
//   --allow-missing  don't fail when curriculum.json lists a lesson whose file doesn't exist yet
//   file ...         validate only these files (cross-file checks still use the whole folder)
import { readFileSync, readdirSync, existsSync } from 'node:fs'
import { join, dirname, basename, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const args = process.argv.slice(2)
const allowMissing = args.includes('--allow-missing')
const only = new Set(args.filter((a) => !a.startsWith('--')).map((f) => resolve(f)))
const errors = []
const warnings = []

const SLUG = /^[a-z0-9][a-z0-9-]*$/
const HINDI = /[ऀ-ॿ]/
const LEVELS = ['PreA1', 'A1', 'A2', 'B1', 'B2', 'C1', 'C2']
const CATEGORIES = ['parts-of-speech', 'tenses', 'verbs', 'sentences', 'transformation', 'usage']
const POS = ['noun', 'verb', 'adjective', 'adverb', 'pronoun', 'preposition', 'conjunction', 'interjection', 'determiner', 'phrase']
const PRACTICE_TYPES = ['translate', 'answer', 'fill', 'rewrite']

function check(file, cond, msg) { if (!cond) errors.push(`${file}: ${msg}`) }
const str = (v) => typeof v === 'string' && v.trim().length > 0
const arr = (v, min = 0) => Array.isArray(v) && v.length >= min
const enHi = (file, where, x) => {
  check(file, x && str(x.en), `${where}: "en" missing`)
  check(file, x && str(x.hi) && HINDI.test(x.hi), `${where}: "hi" must be Hindi (Devanagari)`)
}
function load(path) {
  try { return JSON.parse(readFileSync(path, 'utf8')) } catch (e) { errors.push(`${path}: invalid JSON — ${e.message}`); return null }
}
const list = (dir) => (existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => join(dir, f)) : [])
const wanted = (path) => only.size === 0 || only.has(resolve(path))
const unique = (xs) => new Set(xs).size === xs.length

function mcq(file, where, q) {
  check(file, str(q.id) && SLUG.test(q.id), `${where}: id must be a slug`)
  check(file, str(q.question), `${where}: question missing`)
  check(file, arr(q.options, 2) && q.options.length <= 5 && q.options.every(str), `${where}: needs 2–5 non-empty options`)
  check(file, arr(q.options) && unique(q.options.map((o) => String(o).trim())), `${where}: options must be different`)
  check(file, Number.isInteger(q.answer) && q.answer >= 0 && q.answer < (q.options?.length ?? 0), `${where}: answer must be an option index`)
  check(file, str(q.explanation), `${where}: explanation missing`)
  if (q.explanationHindi !== undefined) check(file, HINDI.test(q.explanationHindi), `${where}: explanationHindi must be Hindi`)
}
const ids = (file, where, xs) => check(file, unique(xs.map((x) => x.id)), `${where}: ids must be unique`)

// ---------------- grammar ----------------
const grammarDir = join(ROOT, 'grammar')
const grammarSlugs = new Set()
const grammarOrders = []
for (const path of list(grammarDir)) {
  const g = load(path); if (!g) continue
  const f = `grammar/${basename(path)}`
  grammarSlugs.add(g.slug)
  grammarOrders.push(g.order)
  if (!wanted(path)) continue
  check(f, g.slug === basename(path, '.json'), 'slug must equal the file name')
  check(f, SLUG.test(g.slug ?? ''), 'slug format')
  check(f, str(g.title) && str(g.hindiTitle) && HINDI.test(g.hindiTitle), 'title / hindiTitle')
  check(f, CATEGORIES.includes(g.category), `category must be one of ${CATEGORIES.join(', ')}`)
  check(f, LEVELS.includes(g.level), 'level')
  check(f, Number.isInteger(g.order) && g.order > 0, 'order must be a positive integer')
  check(f, str(g.summary) && str(g.definition), 'summary / definition')
  check(f, str(g.hindiExplanation) && HINDI.test(g.hindiExplanation) && g.hindiExplanation.length >= 120, 'hindiExplanation must be a real Hindi explanation (≥120 chars)')
  check(f, arr(g.rules, 3), 'rules: at least 3'); (g.rules ?? []).forEach((r, i) => enHi(f, `rules[${i}]`, r))
  check(f, arr(g.formulas, 1), 'formulas: at least 1'); (g.formulas ?? []).forEach((x, i) => check(f, str(x.formula) && str(x.example), `formulas[${i}]`))
  for (const k of ['basic', 'intermediate', 'advanced']) {
    check(f, arr(g.examples?.[k], 3), `examples.${k}: at least 3`); (g.examples?.[k] ?? []).forEach((x, i) => enHi(f, `examples.${k}[${i}]`, x))
  }
  check(f, arr(g.correctIncorrect, 4), 'correctIncorrect: at least 4')
  ;(g.correctIncorrect ?? []).forEach((x, i) => {
    check(f, str(x.incorrect) && str(x.correct) && str(x.why), `correctIncorrect[${i}]`)
    check(f, x.incorrect !== x.correct, `correctIncorrect[${i}]: correct and incorrect are identical`)
    check(f, str(x.whyHindi) && HINDI.test(x.whyHindi), `correctIncorrect[${i}].whyHindi`)
  })
  check(f, arr(g.dailyUse, 4), 'dailyUse: at least 4'); (g.dailyUse ?? []).forEach((x, i) => enHi(f, `dailyUse[${i}]`, x))
  const ex = g.exercises ?? {}
  check(f, arr(ex.mcq, 5), 'exercises.mcq: at least 5'); (ex.mcq ?? []).forEach((q, i) => mcq(f, `mcq[${i}]`, q)); ids(f, 'mcq', ex.mcq ?? [])
  check(f, arr(ex.fillBlank, 4), 'exercises.fillBlank: at least 4')
  ;(ex.fillBlank ?? []).forEach((q, i) => {
    check(f, str(q.id) && SLUG.test(q.id), `fillBlank[${i}].id`)
    check(f, str(q.sentence) && q.sentence.split('___').length === 2, `fillBlank[${i}]: sentence must contain exactly one ___`)
    check(f, str(q.answer) && str(q.explanation), `fillBlank[${i}]: answer / explanation`)
    check(f, q.accept === undefined || (Array.isArray(q.accept) && q.accept.every(str)), `fillBlank[${i}].accept`)
  })
  ids(f, 'fillBlank', ex.fillBlank ?? [])
  check(f, arr(ex.correction, 3), 'exercises.correction: at least 3')
  ;(ex.correction ?? []).forEach((q, i) => {
    check(f, str(q.id) && SLUG.test(q.id), `correction[${i}].id`)
    check(f, str(q.incorrect) && str(q.correct) && str(q.explanation), `correction[${i}]`)
    check(f, q.incorrect !== q.correct, `correction[${i}]: correct and incorrect are identical`)
  })
  ids(f, 'correction', ex.correction ?? [])
}
if (grammarOrders.length) check('grammar/', unique(grammarOrders), 'two topics share the same "order"')

// ---------------- curriculum ----------------
const curPath = join(ROOT, 'curriculum', 'curriculum.json')
const lessonDir = join(ROOT, 'curriculum', 'lessons')
const listed = new Set()
if (existsSync(curPath)) {
  const c = load(curPath)
  for (const l of c?.levels ?? []) {
    check('curriculum.json', SLUG.test(l.slug) && LEVELS.includes(l.cefr) && str(l.title) && HINDI.test(l.hindiTitle ?? ''), `level ${l.slug}`)
    for (const course of l.courses ?? []) {
      check('curriculum.json', SLUG.test(course.slug) && str(course.title) && arr(course.lessons, 1), `course ${course.slug}`)
      for (const s of course.lessons ?? []) {
        check('curriculum.json', !listed.has(s), `lesson ${s} listed twice`)
        listed.add(s)
        if (!existsSync(join(lessonDir, `${s}.json`))) (allowMissing ? warnings : errors).push(`curriculum.json: lesson file curriculum/lessons/${s}.json is missing`)
      }
    }
  }
}
for (const path of list(lessonDir)) {
  const l = load(path); if (!l) continue
  const f = `lessons/${basename(path)}`
  if (!wanted(path)) continue
  check(f, l.slug === basename(path, '.json'), 'slug must equal the file name')
  check(f, listed.has(l.slug), 'lesson is not listed in curriculum.json')
  check(f, str(l.title) && str(l.hindiTitle) && HINDI.test(l.hindiTitle), 'title / hindiTitle')
  check(f, Number.isInteger(l.minutes) && l.minutes > 0 && l.minutes <= 60, 'minutes 1–60')
  enHi(f, 'intro', l.intro)
  if (l.kind === 'grammar') {
    check(f, grammarSlugs.has(l.grammarTopic) || allowMissing, `grammarTopic "${l.grammarTopic}" has no grammar file`)
    continue
  }
  check(f, l.kind === 'lesson', 'kind must be "lesson" or "grammar"')
  check(f, arr(l.sections, 2), 'sections: at least 2')
  ;(l.sections ?? []).forEach((s, i) => {
    const w = `sections[${i}]`
    check(f, str(s.heading), `${w}.heading`)
    enHi(f, w, s)
    check(f, arr(s.rules, 1) || arr(s.examples, 1) || arr(s.words, 1) || (s.table && arr(s.table.rows, 1)), `${w}: needs rules, examples, words or a table`)
    ;(s.rules ?? []).forEach((x, j) => enHi(f, `${w}.rules[${j}]`, x))
    ;(s.examples ?? []).forEach((x, j) => enHi(f, `${w}.examples[${j}]`, x))
    ;(s.words ?? []).forEach((x, j) => enHi(f, `${w}.words[${j}]`, x))
    if (s.table) {
      check(f, arr(s.table.columns, 1) && s.table.columns.every(str), `${w}.table.columns`)
      check(f, (s.table.rows ?? []).every((r) => Array.isArray(r) && r.length === s.table.columns.length), `${w}.table: every row needs one cell per column`)
    }
  })
  check(f, arr(l.practice, 4), 'practice: at least 4')
  ;(l.practice ?? []).forEach((p, i) => {
    check(f, str(p.id) && SLUG.test(p.id), `practice[${i}].id`)
    check(f, PRACTICE_TYPES.includes(p.type), `practice[${i}].type must be ${PRACTICE_TYPES.join('/')}`)
    check(f, str(p.prompt) && str(p.answer) && str(p.explanation), `practice[${i}]: prompt / answer / explanation`)
    check(f, p.accept === undefined || (Array.isArray(p.accept) && p.accept.every(str)), `practice[${i}].accept`)
  })
  ids(f, 'practice', l.practice ?? [])
  check(f, arr(l.quiz, 5), 'quiz: at least 5'); (l.quiz ?? []).forEach((q, i) => mcq(f, `quiz[${i}]`, q)); ids(f, 'quiz', l.quiz ?? [])
}

// ---------------- dictionary ----------------
const dictDir = join(ROOT, 'dictionary')
const seen = new Map()
for (const path of list(dictDir)) {
  const d = load(path); if (!d) continue
  const f = `dictionary/${basename(path)}`
  check(f, str(d.source), 'source missing')
  for (const [i, e] of (d.entries ?? []).entries()) {
    const key = `${(e.word ?? '').toLowerCase()}#${e.sense ?? 1}`
    if (seen.has(key)) errors.push(`${f}: "${e.word}" (sense ${e.sense ?? 1}) duplicates ${seen.get(key)}`)
    seen.set(key, f)
    if (!wanted(path)) continue
    const w = `entries[${i}] "${e.word}"`
    check(f, str(e.word) && e.word === e.word.trim(), `${w}: word`)
    check(f, POS.includes(e.pos), `${w}: pos must be one of ${POS.join(', ')}`)
    check(f, str(e.ipa) && e.ipa.startsWith('/') && e.ipa.endsWith('/'), `${w}: ipa must look like /…/`)
    check(f, str(e.respelling), `${w}: respelling`)
    check(f, str(e.hindi) && HINDI.test(e.hindi), `${w}: hindi`)
    check(f, e.hindiAlt === undefined || (Array.isArray(e.hindiAlt) && e.hindiAlt.every((h) => HINDI.test(h))), `${w}: hindiAlt`)
    check(f, str(e.definition), `${w}: definition`)
    check(f, str(e.hindiExplanation) && HINDI.test(e.hindiExplanation), `${w}: hindiExplanation`)
    check(f, LEVELS.includes(e.level), `${w}: level`)
    check(f, arr(e.examples, 2), `${w}: at least 2 examples`); (e.examples ?? []).forEach((x, j) => enHi(f, `${w}.examples[${j}]`, x))
    for (const k of ['synonyms', 'antonyms', 'related']) check(f, e[k] === undefined || (Array.isArray(e[k]) && e[k].every(str)), `${w}: ${k}`)
    check(f, e.forms === undefined || (Array.isArray(e.forms) && e.forms.every((x) => str(x.label) && str(x.form))), `${w}: forms`)
    check(f, e.idioms === undefined || (Array.isArray(e.idioms) && e.idioms.every((x) => str(x.en) && str(x.meaning) && HINDI.test(x.hi ?? ''))), `${w}: idioms`)
    check(f, e.phrases === undefined || (Array.isArray(e.phrases) && e.phrases.every((x) => str(x.en) && HINDI.test(x.hi ?? ''))), `${w}: phrases`)
  }
}

// ---------------- question bank (Phase 3) ----------------
const Q_TYPES = ['mcq', 'trueFalse', 'fillBlank', 'match', 'rearrange', 'correction', 'findMistake', 'translateHiEn', 'translateEnHi', 'questionAnswer', 'dictation', 'writing', 'speaking']
const TOPICS = ['vocabulary', 'sentence-formation', 'translation', 'conversation', 'reading', 'listening', 'writing', 'speaking']
const DIFFICULTIES = ['easy', 'medium', 'hard']
const qKeys = new Map()
let questionCount = 0
function question(f, where, q, { inPassage = false } = {}) {
  questionCount++
  const w = `${where} "${q.key}"`
  check(f, str(q.key) && SLUG.test(q.key), `${w}: key must be a slug`)
  if (qKeys.has(q.key)) errors.push(`${f}: question key "${q.key}" duplicates ${qKeys.get(q.key)}`)
  qKeys.set(q.key, f)
  check(f, Q_TYPES.includes(q.type), `${w}: type must be one of ${Q_TYPES.join(', ')}`)
  if (inPassage) check(f, ['mcq', 'trueFalse', 'questionAnswer'].includes(q.type), `${w}: passage questions are mcq, trueFalse or questionAnswer`)
  const topic = q.topic ?? (inPassage ? 'reading' : undefined)
  check(f, TOPICS.includes(topic) || (typeof topic === 'string' && topic.startsWith('grammar/') && grammarSlugs.has(topic.slice(8))), `${w}: topic "${topic}" is not valid`)
  check(f, inPassage || LEVELS.includes(q.level), `${w}: level`)
  check(f, inPassage || DIFFICULTIES.includes(q.difficulty), `${w}: difficulty must be easy, medium or hard`)
  check(f, str(q.prompt), `${w}: prompt`)
  check(f, str(q.explanation) || ['writing', 'speaking', 'questionAnswer', 'translateEnHi', 'match'].includes(q.type), `${w}: explanation`)
  if (q.explanationHindi !== undefined) check(f, HINDI.test(q.explanationHindi), `${w}: explanationHindi must be Hindi`)
  check(f, q.accept === undefined || (Array.isArray(q.accept) && q.accept.every(str)), `${w}: accept`)
  switch (q.type) {
    case 'mcq':
      check(f, arr(q.options, 2) && q.options.length <= 5 && q.options.every(str) && unique(q.options.map((o) => o.trim())), `${w}: 2–5 different options`)
      check(f, Number.isInteger(q.answer) && q.answer >= 0 && q.answer < (q.options?.length ?? 0), `${w}: answer must be an option index`)
      break
    case 'trueFalse': check(f, q.answer === 'true' || q.answer === 'false', `${w}: answer must be "true" or "false"`); break
    case 'match':
      check(f, arr(q.pairs, 3) && q.pairs.length <= 6 && q.pairs.every((p) => Array.isArray(p) && p.length === 2 && p.every(str)), `${w}: 3–6 pairs of two strings`)
      check(f, arr(q.pairs) && unique(q.pairs.map((p) => p[0])) && unique(q.pairs.map((p) => p[1])), `${w}: match items must be unique on each side`)
      break
    case 'findMistake':
      check(f, arr(q.segments, 3) && q.segments.every(str), `${w}: at least 3 segments`)
      check(f, Number.isInteger(q.mistake) && q.mistake >= 0 && q.mistake < (q.segments?.length ?? 0), `${w}: mistake must be a segment index`)
      check(f, str(q.answer) && q.answer !== q.segments?.[q.mistake], `${w}: answer must be the corrected segment`)
      break
    case 'rearrange':
      check(f, str(q.answer) && q.answer.trim().split(/\s+/).length >= 3 && q.answer.trim().split(/\s+/).length <= 16, `${w}: answer must have 3–16 words`)
      break
    case 'fillBlank': check(f, str(q.prompt) && q.prompt.split('___').length === 2 && str(q.answer), `${w}: prompt needs exactly one ___ and an answer`); break
    case 'translateHiEn': check(f, HINDI.test(q.prompt ?? '') && str(q.answer) && !HINDI.test(q.answer), `${w}: Hindi prompt and English answer`); break
    case 'translateEnHi': check(f, !HINDI.test(q.prompt ?? '') && HINDI.test(q.answer ?? ''), `${w}: English prompt and Hindi answer`); break
    case 'writing': case 'speaking': case 'questionAnswer':
      check(f, str(q.answer), `${w}: model answer`)
      check(f, q.checklist === undefined || (arr(q.checklist, 1) && q.checklist.every(str)), `${w}: checklist`)
      break
    default: check(f, str(q.answer), `${w}: answer`)
  }
}
for (const path of list(join(ROOT, 'questions'))) {
  const d = load(path); if (!d) continue
  const f = `questions/${basename(path)}`
  check(f, str(d.set) && arr(d.questions, 1), 'needs "set" and "questions"')
  ;(d.questions ?? []).forEach((q, i) => (wanted(path) ? question(f, `questions[${i}]`, q) : qKeys.set(q.key, f)))
}
const passagesPath = join(ROOT, 'reading', 'passages.json')
const passageSlugs = new Set()
if (existsSync(passagesPath)) {
  const d = load(passagesPath)
  const f = 'reading/passages.json'
  for (const [i, p] of (d?.passages ?? []).entries()) {
    const w = `passages[${i}] "${p.slug}"`
    check(f, str(p.slug) && SLUG.test(p.slug) && !passageSlugs.has(p.slug), `${w}: unique slug`)
    passageSlugs.add(p.slug)
    check(f, str(p.title) && LEVELS.includes(p.level), `${w}: title / level`)
    check(f, str(p.text) && p.text.split(/\s+/).length >= 60, `${w}: text of at least 60 words`)
    check(f, str(p.hindiSummary) && HINDI.test(p.hindiSummary), `${w}: hindiSummary`)
    check(f, arr(p.questions, 3), `${w}: at least 3 questions`)
    ;(p.questions ?? []).forEach((q, j) => question(f, `${w}.questions[${j}]`, q, { inPassage: true }))
  }
}

// ---------------- speaking & listening (Phase 4) ----------------
const CATEGORIES_SPEAK = ['daily-life', 'office', 'shopping', 'travel', 'restaurant', 'interview', 'meetings', 'telephone', 'school', 'professional', 'general', 'free']
let scenarioCount = 0, pronunciationItems = 0, listeningCount = 0
const scenariosPath = join(ROOT, 'speaking', 'scenarios.json')
if (existsSync(scenariosPath)) {
  const d = load(scenariosPath); const f = 'speaking/scenarios.json'; const slugs = new Set()
  for (const [i, s] of (d?.scenarios ?? []).entries()) {
    scenarioCount++
    const w = `scenarios[${i}] "${s.slug}"`
    check(f, str(s.slug) && SLUG.test(s.slug) && !slugs.has(s.slug), `${w}: unique slug`); slugs.add(s.slug)
    check(f, ['tutor', 'roleplay'].includes(s.kind), `${w}: kind tutor|roleplay`)
    check(f, CATEGORIES_SPEAK.includes(s.category), `${w}: category`)
    check(f, ['all', 'adults', 'kids'].includes(s.audience), `${w}: audience`)
    check(f, LEVELS.includes(s.level), `${w}: level`)
    check(f, str(s.title) && HINDI.test(s.hindiTitle ?? ''), `${w}: title / hindiTitle`)
    check(f, str(s.description) && HINDI.test(s.hindiDescription ?? ''), `${w}: description / hindiDescription`)
    for (const k of ['aiRole', 'learnerRole', 'goal', 'opening']) check(f, str(s[k]), `${w}: ${k}`)
    check(f, arr(s.followUps, 8) && s.followUps.every(str), `${w}: at least 8 followUps`)
    check(f, arr(s.usefulPhrases, 5), `${w}: at least 5 usefulPhrases`); (s.usefulPhrases ?? []).forEach((x, j) => enHi(f, `${w}.usefulPhrases[${j}]`, x))
    check(f, arr(s.vocabulary, 5) && s.vocabulary.every((v) => str(v.word) && HINDI.test(v.hi ?? '')), `${w}: at least 5 vocabulary items with Hindi`)
    check(f, arr(s.evaluationFocus, 2) && s.evaluationFocus.every(str), `${w}: at least 2 evaluationFocus`)
  }
}
const pronPath = join(ROOT, 'speaking', 'pronunciation.json')
if (existsSync(pronPath)) {
  const d = load(pronPath); const f = 'speaking/pronunciation.json'; const slugs = new Set()
  for (const [i, s] of (d?.sets ?? []).entries()) {
    const w = `sets[${i}] "${s.slug}"`
    check(f, str(s.slug) && SLUG.test(s.slug) && !slugs.has(s.slug), `${w}: unique slug`); slugs.add(s.slug)
    check(f, str(s.title) && HINDI.test(s.hindiTitle ?? '') && LEVELS.includes(s.level) && str(s.focus), `${w}: title, hindiTitle, level, focus`)
    check(f, str(s.tip) && HINDI.test(s.tipHindi ?? ''), `${w}: tip / tipHindi`)
    check(f, arr(s.items, 8), `${w}: at least 8 items`)
    for (const [j, it] of (s.items ?? []).entries()) {
      pronunciationItems++
      check(f, str(it.text) && !HINDI.test(it.text) && it.text.length <= 200, `${w}.items[${j}]: English text up to 200 chars`)
      check(f, it.ipa === undefined || (str(it.ipa) && it.ipa.startsWith('/') && it.ipa.endsWith('/')), `${w}.items[${j}]: ipa like /…/`)
      if (it.hindiHint !== undefined) check(f, HINDI.test(it.hindiHint), `${w}.items[${j}]: hindiHint must be Hindi`)
    }
  }
}
const listenPath = join(ROOT, 'listening', 'exercises.json')
if (existsSync(listenPath)) {
  const d = load(listenPath); const f = 'listening/exercises.json'; const slugs = new Set()
  for (const [i, x] of (d?.exercises ?? []).entries()) {
    listeningCount++
    const w = `exercises[${i}] "${x.slug}"`
    check(f, str(x.slug) && SLUG.test(x.slug) && !slugs.has(x.slug), `${w}: unique slug`); slugs.add(x.slug)
    check(f, str(x.title) && LEVELS.includes(x.level) && ['basic', 'conversation', 'story', 'announcement', 'professional'].includes(x.category), `${w}: title, level, category`)
    check(f, str(x.hindiSummary) && HINDI.test(x.hindiSummary), `${w}: hindiSummary`)
    check(f, arr(x.lines, 3) && x.lines.every((l) => str(l.speaker) && str(l.text) && !HINDI.test(l.text)), `${w}: at least 3 English lines with speakers`)
    check(f, arr(x.questions, 3), `${w}: at least 3 questions`)
    ;(x.questions ?? []).forEach((q, j) => question(f, `${w}.questions[${j}]`, { ...q, topic: q.topic ?? 'listening' }, { inPassage: true }))
  }
}

// ---------------- kids zone (Phase 5) ----------------
let kidThemes = 0, kidStories = 0
const kidsPath = join(ROOT, 'kids', 'kids.json')
if (existsSync(kidsPath)) {
  const d = load(kidsPath); const f = 'kids/kids.json'
  const AGES = ['4-7', '8-12', '4-12']
  const EMOJI = /\p{Extended_Pictographic}/u
  const m = d?.mascot ?? {}
  check(f, str(m.name) && HINDI.test(m.hindiName ?? '') && str(m.kind), 'mascot: name, hindiName, kind')
  for (const [k, min] of [['greetings', 5], ['praise', 8], ['encourage', 5]]) {
    check(f, arr(m[k], min), `mascot.${k}: at least ${min}`); (m[k] ?? []).forEach((x, i) => enHi(f, `mascot.${k}[${i}]`, x))
  }
  const themeSlugs = new Set()
  for (const [i, t] of (d?.themes ?? []).entries()) {
    kidThemes++
    const w = `themes[${i}] "${t.slug}"`
    check(f, str(t.slug) && SLUG.test(t.slug) && !themeSlugs.has(t.slug), `${w}: unique slug`); themeSlugs.add(t.slug)
    check(f, str(t.title) && HINDI.test(t.hindiTitle ?? '') && EMOJI.test(t.emoji ?? '') && AGES.includes(t.ages), `${w}: title, hindiTitle, emoji, ages`)
    check(f, arr(t.items, 10), `${w}: at least 10 items`)
    check(f, t.pictureGames === undefined || typeof t.pictureGames === 'boolean', `${w}: pictureGames must be true/false`)
    const words = new Set()
    for (const [j, it] of (t.items ?? []).entries()) {
      check(f, str(it.word) && !words.has(it.word.toLowerCase()), `${w}.items[${j}]: unique word`); words.add((it.word ?? '').toLowerCase())
      check(f, EMOJI.test(it.emoji ?? '') && [...(it.emoji ?? '')].length <= 4, `${w}.items[${j}] "${it.word}": one emoji`)
      check(f, HINDI.test(it.hindi ?? '') && str(it.sentence) && !HINDI.test(it.sentence), `${w}.items[${j}] "${it.word}": hindi + English sentence`)
      check(f, it.color === undefined || /^#[0-9a-f]{6}$/i.test(it.color), `${w}.items[${j}] "${it.word}": color must be #rrggbb`)
      check(f, it.shape === undefined || ['circle', 'square', 'triangle', 'rectangle', 'oval', 'star', 'heart', 'diamond', 'pentagon', 'hexagon', 'octagon', 'semicircle', 'crescent', 'trapezium', 'cross', 'arrow', 'cube', 'sphere', 'cylinder', 'cone'].includes(it.shape), `${w}.items[${j}] "${it.word}": unknown shape`)
    }
  }
  const storySlugs = new Set()
  for (const [i, s] of (d?.stories ?? []).entries()) {
    kidStories++
    const w = `stories[${i}] "${s.slug}"`
    check(f, str(s.slug) && SLUG.test(s.slug) && !storySlugs.has(s.slug), `${w}: unique slug`); storySlugs.add(s.slug)
    check(f, str(s.title) && HINDI.test(s.hindiTitle ?? '') && AGES.includes(s.ages) && EMOJI.test(s.emoji ?? ''), `${w}: title, hindiTitle, ages, emoji`)
    check(f, arr(s.pages, 4) && s.pages.length <= 8, `${w}: 4–8 pages`)
    ;(s.pages ?? []).forEach((p, j) => check(f, str(p.text) && HINDI.test(p.hindi ?? '') && EMOJI.test(p.emoji ?? ''), `${w}.pages[${j}]: text, hindi, emoji`))
    check(f, arr(s.questions, 3), `${w}: at least 3 questions`)
    ;(s.questions ?? []).forEach((q, j) => check(f, str(q.question) && arr(q.options, 2) && q.options.length <= 4 && unique(q.options) && Number.isInteger(q.answer) && q.answer >= 0 && q.answer < q.options.length, `${w}.questions[${j}]`))
  }
  const st = d?.stickers ?? []
  check(f, arr(st, 20), 'stickers: at least 20')
  check(f, unique(st.map((x) => x.slug)) && st.every((x) => SLUG.test(x.slug ?? '') && EMOJI.test(x.emoji ?? '') && str(x.name) && Number.isInteger(x.stars) && x.stars > 0), 'stickers: slug, emoji, name, stars')
  check(f, st.every((x, i) => i === 0 || x.stars >= st[i - 1].stars), 'stickers: sorted by stars')
}

// ---------------------------------------------------------------- My Learning Journey (journey/outline.json + level-<n>.json)
const journeyDir = join(ROOT, 'journey')
let journeyReady = 0, journeyAll = 0
const outlinePath = join(journeyDir, 'outline.json')
if (existsSync(outlinePath)) {
  const f = 'journey/outline.json'
  const o = load(outlinePath)
  const outlineSessions = new Map()
  ;(o?.levels ?? []).forEach((l, li) => {
    check(f, l.level === li + 1 && str(l.title) && HINDI.test(l.hindiTitle ?? '') && LEVELS.includes(l.cefr) && str(l.description) && HINDI.test(l.hindiDescription ?? ''), `levels[${li}]: level number, titles, cefr, descriptions`)
    for (const c of l.chapters ?? []) {
      check(f, str(c.id) && str(c.title) && HINDI.test(c.hindiTitle ?? '') && arr(c.sessions, 1), `chapter ${c.id}: id, titles, sessions`)
      for (const s of c.sessions ?? []) {
        journeyAll++
        check(f, s.id === `s${String(s.number).padStart(3, '0')}` && !outlineSessions.has(s.id), `session ${s.id}: id must be s + 3-digit number, unique`)
        check(f, str(s.title) && HINDI.test(s.hindiTitle ?? ''), `session ${s.id}: title and hindiTitle`)
        outlineSessions.set(s.id, { ...s, level: l.level, chapter: c.id })
      }
    }
  })
  const numbers = [...outlineSessions.values()].map((s) => s.number)
  check(f, numbers.every((n, i) => n === i + 1), 'sessions must be numbered 1, 2, 3 … in order')
  for (const path of list(journeyDir).filter((p) => /level-\d+\.json$/.test(p))) {
    if (!wanted(path)) continue
    const lf = `journey/${basename(path)}`
    const lv = load(path)
    if (!lv) continue
    check(lf, Number.isInteger(lv.level) && basename(path) === `level-${lv.level}.json`, 'file name must match "level"')
    for (const c of lv.chapters ?? []) for (const s of c.sessions ?? []) {
      const w = `session ${s.id}`
      const o2 = outlineSessions.get(s.id)
      check(lf, !!o2 && o2.number === s.number && o2.chapter === c.id && o2.level === lv.level, `${w}: must match outline.json (id, number, chapter, level)`)
      check(lf, str(s.title) && HINDI.test(s.hindiTitle ?? ''), `${w}: title and hindiTitle`)
      const kind = s.kind ?? 'session'
      check(lf, kind === 'session' || kind === 'assessment', `${w}: kind`)
      check(lf, arr(s.test, kind === 'assessment' ? 15 : 8), `${w}: test needs ${kind === 'assessment' ? 15 : 8}+ questions`)
      ;(s.test ?? []).forEach((q, i) => { mcq(lf, `${w} test[${i}]`, q); check(lf, HINDI.test(q.explanationHindi ?? ''), `${w} test[${i}]: explanationHindi`) })
      const allIds = ['fill', 'mcq', 'build', 'translate', 'test'].flatMap((k) => (s[k] ?? []).map((x) => x.id))
      check(lf, unique(allIds), `${w}: exercise ids must be unique within the session`)
      if (kind === 'session') {
        enHi(lf, `${w}.objective`, s.objective ?? {}); enHi(lf, `${w}.explanation`, s.explanation ?? {})
        check(lf, arr(s.examples, 10), `${w}: at least 10 examples`)
        for (const k of ['rules', 'mistakes', 'fill', 'mcq', 'build', 'translate', 'speak', 'summary']) check(lf, arr(s[k], 1), `${w}: ${k} must not be empty`)
        ;[...(s.rules ?? []), ...(s.examples ?? []), ...(s.speak ?? []), ...(s.summary ?? []), ...(s.formula ?? [])].forEach((x, i) => check(lf, str(x?.en) && HINDI.test(x?.hi ?? ''), `${w}: an en/hi item (#${i + 1}) needs English and Hindi`))
        ;(s.mistakes ?? []).forEach((m, i) => check(lf, str(m.wrong) && str(m.right) && str(m.en) && HINDI.test(m.hi ?? ''), `${w} mistakes[${i}]`))
        ;(s.fill ?? []).forEach((x) => check(lf, str(x.sentence) && x.sentence.split('___').length === 2 && str(x.answer) && str(x.explanation), `${w} fill ${x.id}: one ___, answer, explanation`))
        ;(s.mcq ?? []).forEach((q, i) => mcq(lf, `${w} mcq[${i}]`, q))
        const bag = (xs) => xs.map((x) => x.toLowerCase()).sort().join(' ')
        ;(s.build ?? []).forEach((x) => check(lf, arr(x.words, 2) && str(x.answer) && bag(x.words) === bag(x.answer.split(/\s+/)) && str(x.explanation), `${w} build ${x.id}: words must be the answer's words`))
        ;(s.translate ?? []).forEach((x) => check(lf, HINDI.test(x.hi ?? '') && str(x.answer) && str(x.explanation), `${w} translate ${x.id}: hi, answer, explanation`))
        for (const slug of s.related?.lessons ?? []) check(lf, existsSync(join(lessonDir, `${slug}.json`)), `${w}: related lesson "${slug}" does not exist`)
        for (const slug of s.related?.grammar ?? []) check(lf, grammarSlugs.has(slug), `${w}: related grammar topic "${slug}" does not exist`)
      }
      journeyReady++
    }
  }
}

for (const w of warnings) console.warn(`warn  ${w}`)
if (errors.length) {
  for (const e of errors) console.error(`error ${e}`)
  console.error(`\n${errors.length} problem(s) found.`)
  process.exit(1)
}
console.log(`OK — ${grammarSlugs.size} grammar topics, ${list(lessonDir).length} lesson files (${listed.size} listed), ${seen.size} dictionary entries, ${questionCount} bank questions, ${passageSlugs.size} reading passages, ${scenarioCount} speaking scenarios, ${pronunciationItems} pronunciation items, ${listeningCount} listening exercises, ${kidThemes} kids themes, ${kidStories} kids stories, journey ${journeyReady} of ${journeyAll} sessions written.`)

// engine/build-pipeline/index.js
// ═══════════════════════════════════════════════════════════════════
// 📦 Build Pipeline — Barrel Re-export
// Refactored from build-pipeline.js (7818 lines → 6 modules)
//
//  Module                   Lines    Responsibility
//  ─────────────────────    ──────   ─────────────────────────────
//  context-memory.js         ~600   ContextMemory (session state)
//  ultimate-pipeline.js     ~3280   UltimateBuildPipeline + helpers
//  auto-enhancer.js          ~813   AutoEnhancer (post-build QA)
//  final-fusion.js           ~450   FinalFusion (output merging)
//  mirror-dimension.js       ~212   MirrorDimension (A/B variants)
// ═══════════════════════════════════════════════════════════════════

export { ContextMemory }         from './context-memory.js';
export { UltimateBuildPipeline } from './ultimate-pipeline.js';
export { AutoEnhancer }          from './auto-enhancer.js';
export { FinalFusion }           from './final-fusion.js';
export { MirrorDimension }       from './mirror-dimension.js';

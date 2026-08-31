#!/usr/bin/env bash
#
# The Vercel build, and the build-stamp environment it needs.
#
# This used to be a single line inside vercel.json's "buildCommand". It grew to
# 288 characters, and `vercel deploy --prebuilt` sends buildCommand to the API as
# part of projectSettings, where it is capped at 256:
#
#   Error: Invalid request: `projectSettings.buildCommand` should NOT be longer
#   than 256 characters.
#
# Every QA deploy failed at that step — after building successfully, so the
# failure looked like a deploy problem rather than a config-length one. The build
# ran, passed the design check and the bundle verification, and then the upload
# was rejected on the shape of a setting it had already used.
#
# Moving the plumbing here keeps buildCommand short enough that it cannot come
# back, and puts the defaults somewhere they can be read and commented.
#
# The five REACT_APP_* variables are consumed by src/buildInfo.js and surface as
# window.__PREVIU_BUILD__, which is how anyone answers "which build is actually
# running?" without guessing. Their PREVIU_* inputs are set by
# .github/workflows/deploy-vercel.yml; every one has a fallback so a laptop build
# still produces a coherent stamp rather than failing or lying.
set -euo pipefail

# Which environment this bundle is for. CI passes qa / uat / preview.
export REACT_APP_BUILD_ENV="${PREVIU_BUILD_ENV:-qa}"

# The branch a human can check out. CI passes head_ref on a PR (ref_name there
# is "<number>/merge", which is not a branch anyone can reach);
# VERCEL_GIT_COMMIT_REF is the fallback for a Vercel-side build.
export REACT_APP_BUILD_BRANCH="${PREVIU_BUILD_BRANCH:-${VERCEL_GIT_COMMIT_REF:-unknown}}"

# Which pipeline built it. "local" is the honest answer for a laptop deploy.
export REACT_APP_BUILD_SOURCE="${PREVIU_BUILD_SOURCE:-local}"

# Vercel sets this on its own builders; the workflow sets it explicitly so the
# version badge does not read "dev" on a CI build. Defaulted rather than
# required because `set -u` would otherwise fail a local build.
export REACT_APP_BUILD_SHA="${VERCEL_GIT_COMMIT_SHA:-}"

export REACT_APP_BUILD_TIME="$(date -u +%Y-%m-%dT%H:%M:%SZ)"

npm run build

#!/usr/bin/env bash
# LumReels installer for macOS and Linux.
#
#   curl -fsSL https://raw.githubusercontent.com/lumtekvn/lumreels/main/install/unix/install.sh | bash
#   curl -fsSL https://raw.githubusercontent.com/lumtekvn/lumreels/main/install/unix/install.sh | bash -s -- --dry-run
#   bash install.sh [--dry-run] [--ref v0.6.0] [--dir ~/somewhere/app] [--yes]
#
# What it does, in order:
#   1. checks the machine: OS, free disk space, network access to GitHub;
#   2. checks Node 22+, ffmpeg, Chrome/Chromium and git. Missing ones are installed with Homebrew on macOS
#      (when brew is already installed; this script never installs Homebrew itself) or with apt / dnf / pacman
#      on Linux. Anything that needs sudo is shown first and only runs after you answer "y" (or pass --yes);
#      without a terminal to ask on, the command is printed for you to run;
#   3. clones https://github.com/lumtekvn/lumreels into ~/.lumreels/app at the latest release tag (v*),
#      or updates an existing clone. A clone that sits on a branch other than main stays on that branch;
#   4. runs npm install;
#   5. writes a small `lumreels` launcher into ~/.local/bin. It never edits your shell profile: if that
#      folder is not on PATH it prints the line to add.
# Safe to re-run: it skips what is already there and only updates the code.
# It does not download or run any other script.
#
# Options
#   --dry-run      check and print what would happen; installs, downloads and writes nothing
#   --ref <ref>    tag, commit or branch to install (default: latest v* tag, or main when there is no tag)
#   --dir <path>   install folder (default: $LUMREELS_INSTALL_DIR or ~/.lumreels/app)
#   --bin <path>   folder for the `lumreels` launcher (default: $LUMREELS_BIN_DIR or ~/.local/bin)
#   --yes          do not ask before installing system packages (apt/dnf/pacman use sudo)
#   --no-deps      do not install missing packages, only report them
#   -h, --help     show this help
#
# Everything is wrapped in main() and called on the last line, so a half-downloaded script does nothing.

main() {
  set -u

  local REPO="${LUMREELS_REPO:-https://github.com/lumtekvn/lumreels.git}"
  local INSTALL_DIR="${LUMREELS_INSTALL_DIR:-$HOME/.lumreels/app}"
  local BIN_DIR="${LUMREELS_BIN_DIR:-$HOME/.local/bin}"
  local REF="" DRY_RUN=0 YES=0 NO_DEPS=0
  local ORIG_PATH="$PATH"   # PATH as the user's shell has it (this run may add a Node folder to it)
  local MIN_NODE=22 MIN_FREE_GB=3

  while [ $# -gt 0 ]; do
    case "$1" in
      --dry-run) DRY_RUN=1 ;;
      --yes|-y) YES=1 ;;
      --no-deps) NO_DEPS=1 ;;
      --ref) [ $# -ge 2 ] || { echo "--ref needs a value" >&2; return 2; }; REF="$2"; shift ;;
      --ref=*) REF="${1#--ref=}" ;;
      --dir) [ $# -ge 2 ] || { echo "--dir needs a value" >&2; return 2; }; INSTALL_DIR="$2"; shift ;;
      --dir=*) INSTALL_DIR="${1#--dir=}" ;;
      --bin) [ $# -ge 2 ] || { echo "--bin needs a value" >&2; return 2; }; BIN_DIR="$2"; shift ;;
      --bin=*) BIN_DIR="${1#--bin=}" ;;
      -h|--help)
        local self="${BASH_SOURCE[0]:-$0}"
        if [ -f "$self" ]; then sed -n '2,32p' "$self" | sed 's/^# \{0,1\}//'
        else echo "Options: --dry-run --ref <tag> --dir <path> --bin <path> --yes --no-deps (details at the top of install/unix/install.sh)"; fi
        return 0 ;;
      *) echo "Unknown option: $1 (try --help)" >&2; return 2 ;;
    esac
    shift
  done
  case "$INSTALL_DIR" in "~"/*) INSTALL_DIR="$HOME/${INSTALL_DIR#\~/}" ;; esac
  case "$BIN_DIR" in "~"/*) BIN_DIR="$HOME/${BIN_DIR#\~/}" ;; esac
  # relative --dir / --bin: make them absolute, the launcher runs from anywhere
  case "$INSTALL_DIR" in /*) ;; *) INSTALL_DIR="$PWD/${INSTALL_DIR#./}" ;; esac
  case "$BIN_DIR" in /*) ;; *) BIN_DIR="$PWD/${BIN_DIR#./}" ;; esac

  # the log lives with the user data (~/.lumreels), never next to a custom --dir
  local BASE_DIR LOG_FILE
  BASE_DIR="${LUMREELS_HOME:-$HOME/.lumreels}"
  LOG_FILE="$BASE_DIR/install.log"
  FAILED=0
  WARNED=0

  # ---------- output ----------
  local C_OK="" C_FAIL="" C_WARN="" C_PLAN="" C_DIM="" C_B="" C_0=""
  if [ -t 1 ] && [ -z "${NO_COLOR:-}" ]; then
    C_OK=$'\033[32m'; C_FAIL=$'\033[31m'; C_WARN=$'\033[33m'; C_PLAN=$'\033[36m'; C_DIM=$'\033[2m'; C_B=$'\033[1m'; C_0=$'\033[0m'
  fi
  log() { [ "$DRY_RUN" = 1 ] && return 0; [ -d "$BASE_DIR" ] && printf '%s  %s\n' "$(date '+%Y-%m-%d %H:%M:%S')" "$*" >>"$LOG_FILE" 2>/dev/null; return 0; }
  say() { # say <ok|fail|warn|plan|head|info> <message> [how to fix]
    local kind="$1" msg="$2" hint="${3:-}"
    case "$kind" in
      ok) printf '  %s✓%s %s\n' "$C_OK" "$C_0" "$msg" ;;
      fail) printf '  %s✗ %s%s\n' "$C_FAIL" "$msg" "$C_0"; FAILED=$((FAILED + 1)) ;;
      warn) printf '  %s! %s%s\n' "$C_WARN" "$msg" "$C_0"; WARNED=$((WARNED + 1)) ;;
      plan) printf '  %s→ %s%s\n' "$C_PLAN" "$msg" "$C_0" ;;
      head) printf '\n%s%s%s\n' "$C_B" "$msg" "$C_0" ;;
      *) printf '    %s\n' "$msg" ;;
    esac
    [ -n "$hint" ] && printf '      %sFix: %s%s\n' "$C_DIM" "$hint" "$C_0"
    log "[$kind] $msg${hint:+ | Fix: $hint}"
    return 0
  }
  # run <tag> <cmd...>: run a command, send its output to the log only, return its exit code
  run() {
    local tag="$1"; shift
    log "$tag: $*"
    if [ -d "$BASE_DIR" ]; then "$@" </dev/null >>"$LOG_FILE" 2>&1; else "$@" </dev/null >/dev/null 2>&1; fi
  }
  have() { command -v "$1" >/dev/null 2>&1; }
  sq() { printf "'%s'" "$(printf '%s' "$1" | sed "s/'/'\\\\''/g")"; }   # quote for the shell, single quotes
  dq() { printf '%s' "$1" | sed 's/[\\"$`]/\\&/g'; }                    # escape for inside double quotes
  # ask <question>: y/N on the terminal (works under curl | bash via /dev/tty). --yes answers y; no terminal answers n.
  ask() {
    [ "$YES" = 1 ] && return 0
    { : </dev/tty; } 2>/dev/null || return 1
    local a=""
    printf '  %s? %s [y/N] %s' "$C_PLAN" "$1" "$C_0" >/dev/tty
    read -r a </dev/tty || return 1
    case "$a" in y|Y|yes|YES|Yes) return 0 ;; *) return 1 ;; esac
  }

  # ---------- detection helpers ----------
  local OS ARCH
  OS="$(uname -s 2>/dev/null || echo unknown)"
  ARCH="$(uname -m 2>/dev/null || echo unknown)"

  node_major() { have node || return 1; node -p 'process.versions.node.split(".")[0]' 2>/dev/null; }
  find_chrome() {
    local c
    for c in "${CHROME_PATH:-}" \
      "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \
      "$HOME/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \
      "/Applications/Chromium.app/Contents/MacOS/Chromium" \
      "$HOME/Applications/Chromium.app/Contents/MacOS/Chromium"; do
      [ -n "$c" ] && [ -x "$c" ] && { printf '%s\n' "$c"; return 0; }
    done
    for c in google-chrome google-chrome-stable chromium chromium-browser; do
      have "$c" && { command -v "$c"; return 0; }
    done
    [ -x /snap/bin/chromium ] && { echo /snap/bin/chromium; return 0; }
    return 1
  }
  find_git() {
    have git || return 1
    # macOS ships a /usr/bin/git stub that only opens the "install developer tools" dialog
    if [ "$OS" = Darwin ] && [ "$(command -v git)" = /usr/bin/git ] && ! xcode-select -p >/dev/null 2>&1; then return 1; fi
    git --version >/dev/null 2>&1
  }
  find_brew() {
    if have brew; then command -v brew; return 0; fi
    local b
    for b in /opt/homebrew/bin/brew /usr/local/bin/brew /home/linuxbrew/.linuxbrew/bin/brew; do
      [ -x "$b" ] && { echo "$b"; return 0; }
    done
    return 1
  }
  # latest vX.Y.Z tag on the remote, or nothing
  # (exit 2 = could not ask the remote, which is not the same as "no tag")
  latest_tag() {
    local out
    out="$(git ls-remote --tags --refs "$REPO" 'v*' 2>/dev/null)" || return 2
    printf '%s\n' "$out" | sed -n 's#.*refs/tags/##p' |
      awk -F'[v.-]' '/^v[0-9]+(\.[0-9]+)*$/ { k = sprintf("%06d%06d%06d", $2, $3, $4); if (k > best) { best = k; tag = $0 } } END { if (tag != "") print tag }'
  }

  # Linux package manager: name, whether a package exists, and how to run it as root
  local PM="" SUDO=""
  if [ "$OS" = Linux ]; then
    if have apt-get; then PM=apt; elif have dnf; then PM=dnf; elif have pacman; then PM=pacman; fi
    if [ "$(id -u)" != 0 ]; then SUDO=sudo; have sudo || PM=""; fi
  fi
  # fresh machines / containers have an empty apt cache until `apt-get update`: assume the usual names then
  local APT_EMPTY=0
  if [ "$PM" = apt ] && [ -z "$(apt-cache pkgnames 2>/dev/null | head -n 1)" ]; then APT_EMPTY=1; fi
  pm_has() { # pm_has <package>: the package manager knows this package
    case "$PM" in
      apt)
        if [ "$APT_EMPTY" = 1 ]; then case "$1" in ffmpeg|chromium|git) return 0 ;; *) return 1 ;; esac; fi
        apt-cache show "$1" >/dev/null 2>&1 ;;
      dnf) dnf -q info "$1" >/dev/null 2>&1 ;;
      pacman) pacman -Si "$1" >/dev/null 2>&1 ;;
      *) return 1 ;;
    esac
  }
  pm_node_major() { # major version of the nodejs package the distro would install
    local v=""
    case "$PM" in
      apt) v="$(apt-cache policy nodejs 2>/dev/null | awk '/Candidate:/ { print $2; exit }')" ;;
      dnf) v="$(dnf -q info nodejs 2>/dev/null | awk -F': *' '/^Version/ { print $2; exit }')" ;;
      pacman) v="$(pacman -Si nodejs 2>/dev/null | awk -F': *' '/^Version/ { print $2; exit }')" ;;
    esac
    v="${v#*:}"; v="${v%%.*}"
    case "$v" in ''|*[!0-9]*) return 1 ;; esac
    echo "$v"
  }
  pm_pick() { # pm_pick <dep>: the distro package to install for node|ffmpeg|chrome|git, or nothing
    local p
    case "$1" in
      node)
        if [ "$PM" = dnf ] && pm_has nodejs22; then echo nodejs22; return 0; fi
        local m; m="$(pm_node_major)" || return 1
        [ "$m" -ge "$MIN_NODE" ] && echo nodejs ;;
      ffmpeg) for p in ffmpeg ffmpeg-free; do pm_has "$p" && { echo "$p"; return 0; }; done ;;
      chrome) for p in chromium chromium-browser; do pm_has "$p" && { echo "$p"; return 0; }; done ;;
      git) pm_has git && echo git ;;
    esac
  }
  manual_hint() { # how to install a dependency by hand
    case "$OS:$1" in
      Darwin:node) echo "brew install node   (or the macOS installer at https://nodejs.org)" ;;
      Darwin:ffmpeg) echo "brew install ffmpeg" ;;
      Darwin:chrome) echo "brew install --cask google-chrome   (or https://www.google.com/chrome/)" ;;
      Darwin:git) echo "xcode-select --install   (or brew install git)" ;;
      *:node) echo "Node $MIN_NODE+ from https://nodejs.org/en/download (nvm: nvm install $MIN_NODE). Many distro packages are older than $MIN_NODE." ;;
      *:ffmpeg) echo "install the ffmpeg package of your distro" ;;
      *:chrome) echo "install Google Chrome (https://www.google.com/chrome/) or Chromium; if it lives elsewhere, export CHROME_PATH=/path/to/chrome" ;;
      *:git) echo "install the git package of your distro" ;;
    esac
  }
  dep_ok() { # dep_ok <dep>: present and new enough; prints a short detail
    case "$1" in
      node) local m; m="$(node_major)" || return 1; [ -n "$m" ] && [ "$m" -ge "$MIN_NODE" ] && { echo "v$(node -p 'process.versions.node' 2>/dev/null)"; return 0; }
        echo "found v$(node -p 'process.versions.node' 2>/dev/null), need v$MIN_NODE or newer"; return 1 ;;
      ffmpeg) have ffmpeg && { command -v ffmpeg; return 0; } ;;
      chrome) find_chrome && return 0 ;;
      git) find_git && { git --version 2>/dev/null | head -n 1; return 0; } ;;
    esac
    return 1
  }
  dep_label() { case "$1" in node) echo "Node.js $MIN_NODE+" ;; ffmpeg) echo ffmpeg ;; chrome) echo "Chrome / Chromium" ;; git) echo git ;; esac; }
  # Node 22+ installed somewhere that is not on PATH (~/.local/bin, Homebrew, nvm, volta): use it for this run
  find_off_path_node() {
    local d v
    for d in "$BIN_DIR" "$HOME/.local/bin" /opt/homebrew/bin /usr/local/bin "$HOME/.volta/bin" "$HOME"/.nvm/versions/node/v*/bin; do
      [ -x "$d/node" ] || continue
      v="$("$d/node" -p 'process.versions.node.split(".")[0]' 2>/dev/null)" || continue
      case "$v" in ''|*[!0-9]*) continue ;; esac
      [ "$v" -ge "$MIN_NODE" ] && { echo "$d"; return 0; }
    done
    return 1
  }
  # is $INSTALL_DIR a LumReels clone (and not some other repo the user pointed --dir at)?
  is_lumreels_clone() {
    grep -q '"name": *"lumreels"' "$INSTALL_DIR/package.json" 2>/dev/null || return 1
    local url
    url="$(git -C "$INSTALL_DIR" remote get-url origin 2>/dev/null)" || return 1
    case "$url" in "$REPO"|*/lumreels|*/lumreels.git|*/lumreels/|*:lumreels.git) return 0 ;; esac
    # same repo spelled differently (git on Windows rewrites /c/… as C:/…; a fork or mirror passed via LUMREELS_REPO)
    [ "${url##*/}" = "${REPO##*/}" ]
  }
  # npm rewrites package-lock.json on many machines (another npm version). The file is generated, and a
  # modified copy blocks `git checkout <new tag>`, so put it back to the committed version.
  restore_lock() {
    git -C "$INSTALL_DIR" ls-files --error-unmatch package-lock.json >/dev/null 2>&1 || return 0
    git -C "$INSTALL_DIR" diff --quiet -- package-lock.json 2>/dev/null && return 0
    run git git -C "$INSTALL_DIR" checkout -- package-lock.json
  }
  clone_dirty() { [ -n "$(git -C "$INSTALL_DIR" status --porcelain --untracked-files=no 2>/dev/null)" ]; }

  # ---------- start ----------
  if [ "$DRY_RUN" = 0 ]; then mkdir -p "$BASE_DIR" 2>/dev/null || true; fi
  log "================================================================"
  log "LumReels install started. INSTALL_DIR=$INSTALL_DIR BIN_DIR=$BIN_DIR REF=${REF:-<latest>}"
  printf '\n%sLumReels installer for macOS / Linux%s\n' "$C_B" "$C_0"
  [ "$DRY_RUN" = 1 ] && printf '%s(--dry-run: checks only, nothing is installed or written)%s\n' "$C_PLAN" "$C_0"
  [ "$DRY_RUN" = 0 ] && printf '%sLog: %s%s\n' "$C_DIM" "$LOG_FILE" "$C_0"

  # ---- 1. machine ----
  say head "1. Machine"
  case "$OS" in
    Darwin) say ok "macOS $(sw_vers -productVersion 2>/dev/null || echo '?') ($ARCH)" ;;
    Linux)
      local distro=""
      # shellcheck disable=SC1091
      [ -r /etc/os-release ] && distro="$(. /etc/os-release 2>/dev/null; echo "${PRETTY_NAME:-}")"
      say ok "Linux ${distro:+$distro }($ARCH)"
      if grep -qi microsoft /proc/version 2>/dev/null; then say info "WSL detected: open the app at http://127.0.0.1:4400 in your Windows browser."; fi ;;
    *) say fail "Unsupported system: $OS" "On Windows use install/windows/LumReels-Setup.cmd or install.ps1."
      [ "$DRY_RUN" = 1 ] || return 1 ;;
  esac
  say ok "Shell: bash ${BASH_VERSION:-?}"

  local probe="$INSTALL_DIR"
  while [ ! -d "$probe" ] && [ "$probe" != / ] && [ "$probe" != . ]; do probe="$(dirname "$probe")"; done
  local free_kb
  free_kb="$(df -Pk "$probe" 2>/dev/null | awk 'NR == 2 { print $4 }')"
  case "$free_kb" in
    ''|*[!0-9]*) say warn "Could not read free disk space" ;;
    *)
      local free_gb=$((free_kb / 1024 / 1024))
      if [ "$free_gb" -ge "$MIN_FREE_GB" ]; then say ok "Free disk space: ${free_gb} GB"
      else say fail "Only ${free_gb} GB free (need at least ${MIN_FREE_GB} GB)" "Free some space, or install elsewhere: --dir /bigger/disk/lumreels"; fi ;;
  esac

  local online=0
  if have curl; then curl -fsSI --max-time 8 https://github.com >/dev/null 2>&1 && online=1
  elif have wget; then wget -q --spider --timeout=8 https://github.com >/dev/null 2>&1 && online=1
  else online=2; fi
  case "$online" in
    1) say ok "Network: github.com reachable" ;;
    2) say info "No curl or wget to test the network; git will tell" ;;
    *) say fail "Cannot reach github.com" "Check your network / proxy / VPN, then run the installer again." ;;
  esac

  local BREW=""
  if [ "$OS" = Darwin ]; then
    if BREW="$(find_brew)"; then say ok "Homebrew: $BREW"
    else
      BREW=""
      say warn "Homebrew not found: missing tools are listed with how to install them" "Install Homebrew yourself from https://brew.sh (this script does not), or install each tool by hand."
    fi
  elif [ "$OS" = Linux ]; then
    if [ -n "$PM" ]; then say ok "Package manager: $PM${SUDO:+ (needs sudo, will ask first)}"
    else say warn "No apt, dnf or pacman: missing tools are listed with how to install them"; fi
  fi

  # ---- 2. dependencies ----
  say head "2. Required tools"
  local nm=""; nm="$(node_major 2>/dev/null)" || nm=""
  case "$nm" in ''|*[!0-9]*) nm=0 ;; esac
  if [ "$nm" -lt "$MIN_NODE" ]; then
    local nd
    if nd="$(find_off_path_node)"; then
      PATH="$nd:$PATH"; export PATH
      say warn "Using Node from $nd, which is not on your PATH" "Add it to PATH (the lumreels command remembers it either way): export PATH=\"$(dq "$nd"):\$PATH\""
    fi
  fi
  local dep detail p planned="" pkgs="" brew_formulae="" brew_casks="" declined=0
  for dep in node ffmpeg chrome git; do
    if detail="$(dep_ok "$dep")"; then say ok "$(dep_label "$dep"): $detail"; continue; fi
    local why=""; [ -n "$detail" ] && why=" ($detail)"
    if [ "$OS" = Darwin ] && [ -n "$BREW" ]; then
      planned="$planned $dep"
      case "$dep" in chrome) brew_casks="$brew_casks google-chrome" ;; *) brew_formulae="$brew_formulae $dep" ;; esac
      say plan "$(dep_label "$dep"): missing$why → brew install $([ "$dep" = chrome ] && echo '--cask google-chrome' || echo "$dep")"
    elif [ "$OS" = Linux ] && [ -n "$PM" ] && p="$(pm_pick "$dep")" && [ -n "$p" ]; then
      pkgs="$pkgs $p"; planned="$planned $dep"
      say plan "$(dep_label "$dep"): missing$why → $PM package: $p"
    else
      say fail "$(dep_label "$dep"): missing$why" "$(manual_hint "$dep")"
    fi
  done

  if [ -n "$brew_formulae$brew_casks" ]; then
    if [ "$DRY_RUN" = 1 ] || [ "$NO_DEPS" = 1 ]; then
      [ -n "$brew_formulae" ] && say plan "Would run: brew install$brew_formulae"
      [ -n "$brew_casks" ] && say plan "Would run: brew install --cask$brew_casks"
    else
      if [ -n "$brew_formulae" ]; then
        say info "Running: brew install$brew_formulae (no sudo needed)…"
        # shellcheck disable=SC2086
        run brew "$BREW" install $brew_formulae || say warn "brew install$brew_formulae failed, see $LOG_FILE"
      fi
      if [ -n "$brew_casks" ]; then
        say info "Running: brew install --cask$brew_casks…"
        # shellcheck disable=SC2086
        run brew "$BREW" install --cask $brew_casks || say warn "brew install --cask$brew_casks failed, see $LOG_FILE"
      fi
      eval "$("$BREW" shellenv 2>/dev/null)" || true
    fi
  fi

  if [ -n "$pkgs" ]; then
    local install_cmd update_cmd=""
    case "$PM" in
      apt) update_cmd="$SUDO apt-get update"; install_cmd="$SUDO apt-get install -y$pkgs" ;;
      dnf) install_cmd="$SUDO dnf install -y$pkgs" ;;
      pacman) install_cmd="$SUDO pacman -S --needed --noconfirm$pkgs" ;;
    esac
    update_cmd="${update_cmd# }"; install_cmd="${install_cmd# }"
    if [ "$DRY_RUN" = 1 ] || [ "$NO_DEPS" = 1 ]; then
      say plan "Would run: ${update_cmd:+$update_cmd && }$install_cmd"
    elif ask "Install$pkgs now with: ${update_cmd:+$update_cmd && }$install_cmd"; then
      # sudo may prompt for your password on the terminal; output goes to the terminal so you can see it
      local rc=0 tty_in=/dev/null
      { : </dev/tty; } 2>/dev/null && tty_in=/dev/tty
      if [ -n "$update_cmd" ]; then $update_cmd <"$tty_in" || rc=$?; fi
      [ "$rc" = 0 ] && { $install_cmd <"$tty_in" || rc=$?; }
      [ "$rc" = 0 ] || say warn "Package install exited with code $rc"
    else
      declined=1
      say fail "Skipped installing$pkgs" "Run it yourself, then run this installer again: ${update_cmd:+$update_cmd && }$install_cmd"
    fi
  fi

  # re-check after installing
  if [ "$DRY_RUN" = 0 ] && [ "$NO_DEPS" = 0 ] && [ "$declined" = 0 ] && [ -n "$planned" ]; then
    hash -r 2>/dev/null || true
    for dep in $planned; do
      if detail="$(dep_ok "$dep")"; then say ok "$(dep_label "$dep"): installed ($detail)"
      else say fail "$(dep_label "$dep"): still missing" "$(manual_hint "$dep")"; fi
    done
  elif [ "$NO_DEPS" = 1 ] && [ -n "$planned" ]; then
    say fail "Missing:$planned (--no-deps: not installed)" "Install them as shown above, then run again."
  fi

  local m; m="$(node_major 2>/dev/null)" || m=0
  [ -n "$m" ] || m=0
  if [ "$DRY_RUN" = 0 ] && { ! find_git || [ "$m" -lt "$MIN_NODE" ]; }; then
    say head "Stopped"
    say fail "git or Node $MIN_NODE+ is missing, so the code cannot be fetched yet" "Fix the ✗ items above, then run the installer again (re-running is safe)."
    return 1
  fi

  # ---- 3. code ----
  say head "3. LumReels code"
  local want="$REF"
  if [ -z "$want" ]; then
    local lt_rc=0
    if ! find_git; then
      say plan "git is not installed yet: the latest release is looked up once it is"
    else
      want="$(latest_tag)" || lt_rc=$?
      if [ -n "$want" ]; then say ok "Latest release: $want"
      elif [ "$lt_rc" = 2 ]; then
        say fail "Could not ask GitHub for the latest release (network?)" "Check your connection and run again, or pin a version: --ref v0.6.0"
        [ "$DRY_RUN" = 1 ] || return 1
      else say warn "No release tag (v*) found: using main, the newest unreleased code" "Pin a version with --ref <tag or commit>"; fi
    fi
  else
    say info "Installing --ref $want"
  fi

  if [ -d "$INSTALL_DIR/.git" ] && ! is_lumreels_clone; then
    say fail "$INSTALL_DIR is a git repository, but not a LumReels clone (origin: $(git -C "$INSTALL_DIR" remote get-url origin 2>/dev/null || echo none))" \
      "Nothing was changed there. Install elsewhere: --dir <empty folder> (default ~/.lumreels/app)"
    [ "$DRY_RUN" = 1 ] || return 1
  elif [ -d "$INSTALL_DIR/.git" ]; then
    local branch="" cur=""
    branch="$(git -C "$INSTALL_DIR" symbolic-ref -q --short HEAD 2>/dev/null || true)"
    cur="$(git -C "$INSTALL_DIR" describe --tags --always 2>/dev/null || echo '?')"
    if [ -z "$REF" ] && [ -n "$branch" ] && [ "$branch" != main ]; then
      # someone switched this clone to their own branch: keep it, just fast-forward it (their lock file is theirs)
      if ! git -C "$INSTALL_DIR" rev-parse --abbrev-ref '@{u}' >/dev/null 2>&1; then say ok "Found $INSTALL_DIR on local branch $branch (no upstream): kept as is"
      elif [ "$DRY_RUN" = 1 ]; then say plan "Found $INSTALL_DIR on branch $branch → would keep that branch (git pull --ff-only)"
      elif run git git -C "$INSTALL_DIR" pull --ff-only --quiet; then say ok "Updated $INSTALL_DIR (kept branch $branch)"
      else
        say fail "Could not update branch $branch (local changes, diverged, or offline): still on $cur" "cd \"$INSTALL_DIR\" && git status   (then git stash && git pull && git stash pop)"
        return 1
      fi
    elif [ "$DRY_RUN" = 1 ]; then
      say plan "Found $INSTALL_DIR at $cur → would update to ${want:-main} (git fetch + checkout)"
      git -C "$INSTALL_DIR" diff --quiet -- package-lock.json 2>/dev/null || say plan "package-lock.json was rewritten by npm → would reset it first"
    else
      local ok=1 target="${want:-main}"
      restore_lock
      if clone_dirty; then
        say fail "$INSTALL_DIR has local changes, so it cannot move to $target: still on $cur" "cd \"$INSTALL_DIR\" && git status   (git stash sets the changes aside), then run the installer again"
        return 1
      fi
      # --force: a release tag that was moved on GitHub replaces the old local one instead of failing forever
      run git git -C "$INSTALL_DIR" fetch --quiet --tags --force origin || ok=0
      [ "$ok" = 1 ] && { run git git -C "$INSTALL_DIR" checkout --quiet "$target" || ok=0; }
      # a branch (main, or --ref <branch>): pull its newest commits
      if [ "$ok" = 1 ] && git -C "$INSTALL_DIR" symbolic-ref -q HEAD >/dev/null 2>&1; then
        run git git -C "$INSTALL_DIR" pull --ff-only --quiet || ok=0
      fi
      if [ "$ok" = 1 ]; then say ok "Updated $INSTALL_DIR ($cur → $target)"
      else
        say fail "Could not update to $target (offline, or --ref does not exist): still on $cur" "Details in $LOG_FILE. Check: cd \"$INSTALL_DIR\" && git status"
        return 1
      fi
    fi
  elif [ ! -e "$INSTALL_DIR" ] || [ -z "$(ls -A "$INSTALL_DIR" 2>/dev/null)" ]; then
    if [ "$DRY_RUN" = 1 ]; then say plan "Would run: git clone $REPO \"$INSTALL_DIR\"${want:+ and check out $want}"
    else
      mkdir -p "$(dirname "$INSTALL_DIR")"
      local ok=1
      run git git clone --quiet "$REPO" "$INSTALL_DIR" || ok=0
      [ "$ok" = 1 ] && [ -n "$want" ] && { run git git -C "$INSTALL_DIR" checkout --quiet "$want" || ok=0; }
      if [ "$ok" = 1 ]; then say ok "Downloaded into $INSTALL_DIR${want:+ ($want)}"
      else say fail "git clone failed" "Check your network (and that --ref exists), then run again. Details in $LOG_FILE"; return 1; fi
    fi
  else
    say fail "$INSTALL_DIR already has files but is not a git clone" "Move or delete that folder, or install elsewhere: --dir <empty folder>"
    [ "$DRY_RUN" = 1 ] || return 1
  fi

  # ---- 4. npm install ----
  say head "4. Libraries (npm install)"
  if [ "$DRY_RUN" = 1 ]; then
    if [ -d "$INSTALL_DIR/node_modules/hyperframes" ]; then say plan "node_modules found → would re-run npm install (quick, fills in what is missing)"
    else say plan "Would run: npm install (about 300 MB, 2–5 minutes)"; fi
  else
    local npm_ok=0
    if [ ! -d "$INSTALL_DIR/node_modules" ] && [ -f "$INSTALL_DIR/package-lock.json" ]; then
      # first install: npm ci installs exactly the locked versions and never rewrites the lock
      say info "Running npm ci (first time takes 2–5 minutes)…"
      (cd "$INSTALL_DIR" && run npm npm ci --no-audit --no-fund) && npm_ok=1
      [ "$npm_ok" = 1 ] || say info "npm ci did not work (see log), trying npm install…"
    fi
    if [ "$npm_ok" = 0 ]; then
      say info "Running npm install…"
      (cd "$INSTALL_DIR" && run npm npm install --no-audit --no-fund) && npm_ok=1
    fi
    if [ "$npm_ok" = 1 ]; then
      say ok "Libraries and fonts installed"
      # keep the clone clean so the next update can switch versions
      restore_lock
    else say fail "npm install failed" "See $LOG_FILE. Retry: cd \"$INSTALL_DIR\" && npm install"; return 1; fi
  fi

  # ---- 5. launcher ----
  say head "5. The lumreels command"
  local launcher="$BIN_DIR/lumreels" marker="# lumreels-launcher"
  if [ -e "$launcher" ] && ! grep -q "$marker" "$launcher" 2>/dev/null; then
    say warn "$launcher exists and was not made by this installer: left alone" "Start the app with: cd \"$INSTALL_DIR\" && npm start"
  elif [ "$DRY_RUN" = 1 ]; then
    say plan "Would write $launcher (starts the app and opens your browser)"
  else
    mkdir -p "$BIN_DIR"
    local node_dir=""; node_dir="$(dirname "$(command -v node)")" 2>/dev/null || node_dir=""
    if write_launcher "$launcher" "$INSTALL_DIR" "$marker" "$node_dir" && chmod 755 "$launcher"; then say ok "Wrote $launcher"
    else say fail "Could not write $launcher" "Start the app with: cd \"$INSTALL_DIR\" && npm start"; fi
  fi
  local on_path=0
  case ":$ORIG_PATH:" in *":$BIN_DIR:"*) on_path=1 ;; esac
  if [ "$on_path" = 0 ]; then
    local rc_file="$HOME/.bashrc"
    [ "$OS" = Darwin ] && rc_file="$HOME/.bash_profile"
    case "${SHELL:-}" in */zsh) rc_file="$HOME/.zshrc" ;; */fish) rc_file="" ;; esac
    say info "$BIN_DIR is not on your PATH. This installer does not edit shell files; to add it:"
    local line
    line="export PATH=\"$(dq "$BIN_DIR"):\$PATH\""
    if [ -n "$rc_file" ]; then say info "  echo $(sq "$line") >> $(sq "$rc_file") && $line"
    else say info "  fish_add_path $(sq "$BIN_DIR")"; fi
  fi

  # ---- summary ----
  say head "Result"
  if [ "$DRY_RUN" = 1 ]; then
    if [ "$FAILED" -gt 0 ]; then say fail "$FAILED item(s) need fixing by hand before installing (see ✗ above)"; return 1; fi
    say ok "This machine can install LumReels. Run again without --dry-run to install."
    return 0
  fi
  if [ "$FAILED" -gt 0 ]; then say fail "Installed, but $FAILED item(s) failed (see ✗ above, details in $LOG_FILE)"; return 1; fi
  local start_cmd="lumreels"
  [ "$on_path" = 0 ] && start_cmd="$launcher"
  say ok "Done. Start LumReels with:  $start_cmd"
  say info "It opens http://127.0.0.1:4400. On first launch the System check screen asks for an Anthropic key"
  say info "or a signed-in Claude Code. Run this installer again any time to update."
  return 0
}

# The launcher written to ~/.local/bin/lumreels. Its own code, not a copy from the repo, so it also works
# when the installed tag is older than this installer.
write_launcher() { # write_launcher <file> <app dir> <marker> [node dir]
  local q qn
  q="$(printf '%s' "$2" | sed "s/'/'\\\\''/g")"
  qn="$(printf '%s' "${4:-}" | sed "s/'/'\\\\''/g")"
  cat >"$1" <<EOF
#!/bin/sh
$3 (written by LumReels install/unix/install.sh; re-running the installer rewrites it)
#   lumreels            start the app (or reuse a running one) and open http://127.0.0.1:\${PORT:-4400}
#   lumreels <command>  run the CLI, e.g. lumreels templates, lumreels make --template 009 --content "…"
#   lumreels update     re-run the installer from the installed copy (updates to the latest release)
APP_DIR='$q'
NODE_DIR='$qn'
EOF
  cat >>"$1" <<'EOF'
[ -n "${LUMREELS_APP_DIR:-}" ] && APP_DIR="$LUMREELS_APP_DIR"
# the Node the installer used (it may not be on PATH in every shell, e.g. ~/.local/bin or nvm)
if [ -n "$NODE_DIR" ] && [ -x "$NODE_DIR/node" ]; then PATH="$NODE_DIR:$PATH"; export PATH; fi
PORT="${PORT:-4400}"
URL="http://127.0.0.1:$PORT/"
if [ ! -f "$APP_DIR/server/server.mjs" ]; then
  echo "LumReels not found in $APP_DIR. Run the installer again." >&2
  exit 1
fi
if ! command -v node >/dev/null 2>&1; then
  echo "Node.js is not on PATH. Run the LumReels installer again." >&2
  exit 1
fi
case "${1:-}" in
  update)
    shift
    if [ -f "$APP_DIR/install/unix/install.sh" ]; then exec bash "$APP_DIR/install/unix/install.sh" --dir "$APP_DIR" "$@"; fi
    echo "This copy has no install/unix/install.sh yet. Run the one-line installer from the README." >&2
    exit 1 ;;
  -h|--help) sed -n '3,5p' "$0" | sed 's/^# \{0,1\}//'; exit 0 ;;
  ?*) exec node "$APP_DIR/cli.mjs" "$@" ;;
esac
up() { node -e "fetch(process.argv[1]+'api/version').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))" "$URL" 2>/dev/null; }
open_url() {
  [ -n "${LUMREELS_NO_BROWSER:-}" ] && return 0
  if [ "$(uname -s)" = Darwin ]; then open "$URL"
  elif command -v xdg-open >/dev/null 2>&1 && [ -n "${DISPLAY:-}${WAYLAND_DISPLAY:-}" ]; then xdg-open "$URL" >/dev/null 2>&1
  else echo "Open $URL in your browser."; fi
}
if up; then echo "LumReels is already running: $URL"; open_url; exit 0; fi
if [ -z "${CHROME_PATH:-}" ]; then
  for c in "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" "$HOME/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \
    "/Applications/Chromium.app/Contents/MacOS/Chromium" /usr/bin/google-chrome /usr/bin/google-chrome-stable /usr/bin/chromium /usr/bin/chromium-browser /snap/bin/chromium; do
    if [ -x "$c" ]; then CHROME_PATH="$c"; export CHROME_PATH; break; fi
  done
fi
# open the browser once the server answers (up to 5 minutes: npm start may first ask about an update)
( i=0; while [ $i -lt 600 ]; do if up; then open_url; exit 0; fi; sleep 0.5; i=$((i + 1)); done ) &
cd "$APP_DIR" || exit 1
echo "Starting LumReels on $URL (Ctrl+C to stop)…"
PORT="$PORT" exec npm start
EOF
}

main "$@"

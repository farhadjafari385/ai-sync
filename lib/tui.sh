#!/usr/bin/env bash
# Raw-TTY 3D-Spin Kitsune TUI & crisp non-interactive output helpers.
# Strictly Bash 3.2 compatible (stty/dd fallback on Bash < 4, read -rsn1 -t on Bash >= 4).

TUI_ANIM_MODE="3d-spin"
TUI_THEME="cobalt-rose"
TUI_COLOR_MODE="truecolor"
TUI_PLAYING=1
TUI_FRAME_IDX=0
TUI_FOCUSED_IDX=0
TUI_HELP_OPEN=0
TUI_NOTICE=""
TUI_SAVED_STTY=""
TUI_ACTIVE=0
TUI_ACTION=""
_TUI_RESIZED=0
_TUI_EOF=0
_TUI_KEY=""

_tui_term_rows() {
  local rows=""
  rows="$(stty size 2>/dev/null | awk '{print $1}')" || rows=""
  case "$rows" in
    ''|*[!0-9]*)
      rows="$(tput lines 2>/dev/null || echo 24)"
      ;;
  esac
  case "$rows" in
    ''|*[!0-9]*) rows=24 ;;
  esac
  if [ "$rows" -lt 8 ]; then
    rows=8
  fi
  printf '%s' "$rows"
}

_tui_meta_text() {
  local os_name="${1:-linux}"
  local spin_len="${#SPINNER_FRAMES[@]}"
  local spin_ch="${SPINNER_FRAMES[$((TUI_FRAME_IDX % spin_len))]}"
  if [ "$TUI_ANIM_MODE" = "static" ]; then
    printf 'static · %s' "$os_name"
  elif [ "$TUI_PLAYING" -eq 0 ]; then
    printf 'paused · 3d-spin · %s' "$os_name"
  else
    printf '%s 3d-spin %d/8 · 4fps · %s' "$spin_ch" "$((TUI_FRAME_IDX + 1))" "$os_name"
  fi
}

_tui_divider() {
  local use_ascii="$1"
  if [ "$use_ascii" -eq 1 ]; then
    printf '%s' "----------------------------------------------------------------------------"
  else
    printf '%s%s%s' "$UI_MUTED" "────────────────────────────────────────────────────────────────────────────" "$UI_RST"
  fi
}

_tui_keycap() {
  # _tui_keycap <pri|hot|dim> <key> <label>
  local style="$1"
  local key="$2"
  local label="$3"
  if [ "$TUI_COLOR_MODE" = "ascii" ]; then
    printf '[%s]%s' "$key" "$label"
    return 0
  fi
  local bg="$UI_KEY_DIM"
  case "$style" in
    pri) bg="$UI_KEY" ;;
    hot) bg="$UI_KEY_HOT" ;;
  esac
  printf '%s%s%s %s%s%s' "$bg" "$key" "$UI_RST" "$UI_DIM" "$label" "$UI_RST"
}

_badge_for_idx() {
  case "$1" in
    0) printf '%s' "$BADGE_CL" ;;
    1) printf '%s' "$BADGE_CX" ;;
    2) printf '%s' "$BADGE_AG" ;;
    3) printf '%s' "$BADGE_CR" ;;
    4) printf '%s' "$BADGE_OC" ;;
    5) printf '%s' "$BADGE_T3" ;;
    6) printf '%s' "$BADGE_VS" ;;
    7) printf '%s' "$BADGE_OW" ;;
    *) printf '%s' "$BADGE_OFF" ;;
  esac
}

tui_banner() {
  local title="${1:-ai-sync}"
  local subtitle="${2:-}"
  if [ "$TUI_COLOR_MODE" = "ascii" ]; then
    printf '== %s v2.0 ==\n' "$title"
    [ -n "$subtitle" ] && printf '   %s\n' "$subtitle"
  else
    printf '%s%s%s %sv2.0%s' "$UI_PRI" "$UI_BOLD" "$title" "$UI_MUTED" "$UI_RST"
    [ -n "$subtitle" ] && printf ' %s· %s%s' "$UI_MUTED" "$subtitle" "$UI_RST"
    printf '\n'
  fi
}

tui_step() {
  local glyph="≡"
  [ "$TUI_COLOR_MODE" = "ascii" ] && glyph="#"
  printf '%s%s%s %s\n' "$UI_HOT" "$glyph" "$UI_RST" "$1"
}

tui_ok() {
  local glyph="✓"
  [ "$TUI_COLOR_MODE" = "ascii" ] && glyph="+"
  printf '  %s%s%s %s\n' "$UI_OK" "$glyph" "$UI_RST" "$1"
}

tui_warn() {
  local glyph="!"
  printf '  %s%s%s %s\n' "$UI_WARN" "$glyph" "$UI_RST" "$1" >&2
}

tui_err() {
  local glyph="×"
  [ "$TUI_COLOR_MODE" = "ascii" ] && glyph="x"
  printf '  %s%s%s %s\n' "$UI_HOT" "$glyph" "$UI_RST" "$1" >&2
}

tui_status_table() {
  local os_name="$1"
  local target_home="$2"
  local use_ascii=0
  [ "$TUI_COLOR_MODE" = "ascii" ] && use_ascii=1

  kitsune_prebake "$TUI_ANIM_MODE" "$TUI_THEME" "$TUI_COLOR_MODE"
  printf '\n'
  tui_banner "ai-sync" "$os_name · bash ${BASH_VERSINFO[0]}.${BASH_VERSINFO[1]} · $TUI_THEME"
  printf '  %sHOME:%s %s\n' "$UI_MUTED" "$UI_RST" "$target_home"
  printf '  %sTools:%s node=%s  python=%s  uv=%s  graphify=%s  sched=%s\n\n' \
    "$UI_MUTED" "$UI_RST" \
    "${HOST_NODE_BIN:-missing}" \
    "${PYTHON_BIN:-missing}" \
    "${HOST_UV_BIN:-missing}" \
    "${HOST_GRAPHIFY_VER:-missing}" \
    "$HOST_SCHEDULER"

  local i badge_col st_col st_sym sel_mark code
  for i in 0 1 2 3 4 5 6 7; do
    code="${CLI_CODES[$i]}"
    if [ "${CLI_SELECTED[$i]}" = "1" ]; then
      badge_col="$(_badge_for_idx "$i")"
      sel_mark="[x]"
    else
      badge_col="$BADGE_OFF"
      sel_mark="[ ]"
    fi
    case "${CLI_STATUS[$i]}" in
      synced)
        st_col="$UI_OK"
        if [ "$use_ascii" -eq 1 ]; then st_sym="+"; else st_sym="●"; fi
        ;;
      update)
        st_col="$UI_WARN"
        if [ "$use_ascii" -eq 1 ]; then st_sym="^"; else st_sym="↑"; fi
        ;;
      *)
        st_col="$UI_DIM"
        if [ "$use_ascii" -eq 1 ]; then st_sym="-"; else st_sym="○"; fi
        ;;
    esac
    if [ "$use_ascii" -eq 1 ]; then
      printf '  %s [%s] %-15s %-9s %s %-11s %s\n' \
        "$sel_mark" "$code" "${CLI_NAMES[$i]}" "${CLI_VERS[$i]}" "$st_sym" "${CLI_STATUS_TEXT[$i]}" "${CLI_DESC[$i]}"
    else
      printf '  %s%s%s %s %s %s %s%-15s%s %s%-9s%s %s%s %-11s%s %s%s%s\n' \
        "$UI_PRI" "$sel_mark" "$UI_RST" \
        "$badge_col" "$code" "$UI_RST" \
        "$UI_FG" "${CLI_NAMES[$i]}" "$UI_RST" \
        "$UI_DIM" "${CLI_VERS[$i]}" "$UI_RST" \
        "$st_col" "$st_sym" "${CLI_STATUS_TEXT[$i]}" "$UI_RST" \
        "$UI_MUTED" "${CLI_DESC[$i]}" "$UI_RST"
    fi
  done
  printf '\n'
}

tui_cleanup() {
  if [ "$TUI_ACTIVE" -eq 1 ]; then
    TUI_ACTIVE=0
    if [ -n "$TUI_SAVED_STTY" ]; then
      stty "$TUI_SAVED_STTY" 2>/dev/null || stty sane 2>/dev/null || true
    fi
    printf '\033[?2026l\033[0m\033[?25h\033[?1049l'
  fi
}

_tui_draw_all() {
  local os_name="$1"
  local use_ascii=0
  [ "$TUI_COLOR_MODE" = "ascii" ] && use_ascii=1

  local rows
  rows="$(_tui_term_rows)"
  local compact=0
  local max_cli=8
  if [ "$rows" -lt 22 ]; then
    compact=1
    if [ "$rows" -lt 12 ]; then
      max_cli=$((rows - 6))
    else
      max_cli=$((rows - 7))
    fi
    [ "$max_cli" -lt 0 ] && max_cli=0
    [ "$max_cli" -gt 8 ] && max_cli=8
  fi

  local rail_glyph="┃"
  local arrow_lbl="↑↓"
  local step_arrow="→"
  if [ "$use_ascii" -eq 1 ]; then
    rail_glyph="|"
    arrow_lbl="Up/Dn"
    step_arrow="->"
  fi

  local sel_count
  sel_count="$(cli_selected_count)"
  local fbase=$((TUI_FRAME_IDX * 4))
  local meta_txt theme_pad div
  meta_txt="$(_tui_meta_text "$os_name")"
  printf -v theme_pad '%-11.11s' "$TUI_THEME"
  div="$(_tui_divider "$use_ascii")"

  local eol=$'\033[K\n'
  local buf=$'\033[?2026h\033[H'
  local line

  # Rows 1-4: Header beside centered 8x4 3D-Spin Kitsune (meta pinned at col 43)
  printf -v line '  %s   %s%sai-sync%s %sv2.0%s  %s[%s]%s  %s%s%s' \
    "${KITSUNE_LINES[$((fbase + 0))]}" \
    "$UI_PRI" "$UI_BOLD" "$UI_RST" "$UI_MUTED" "$UI_RST" \
    "$UI_HOT" "$theme_pad" "$UI_RST" \
    "$UI_MUTED" "$meta_txt" "$UI_RST"
  buf="${buf}${line}${eol}"

  printf -v line '  %s   %sSync rules, skills, hooks & MCPs across your AI CLIs%s' \
    "${KITSUNE_LINES[$((fbase + 1))]}" "$UI_FG" "$UI_RST"
  buf="${buf}${line}${eol}"

  printf -v line '  %s   %sSafe atomic merge + auto-backup (keeps logins & custom config)%s' \
    "${KITSUNE_LINES[$((fbase + 2))]}" "$UI_DIM" "$UI_RST"
  buf="${buf}${line}${eol}"

  printf -v line '  %s   %sStep 1/3:%s %sPick CLIs %s [F2] Preview %s [Enter] Sync %s [F5] Verify%s' \
    "${KITSUNE_LINES[$((fbase + 3))]}" \
    "$UI_HOT" "$UI_RST" "$UI_MUTED" "$step_arrow" "$step_arrow" "$step_arrow" "$UI_RST"
  buf="${buf}${line}${eol}"

  if [ "$compact" -eq 0 ]; then
    buf="${buf}  ${div}${eol}"
    printf -v line '     %sPick  CLI             Ver       Status        What gets synced%s' \
      "$UI_MUTED" "$UI_RST"
    buf="${buf}${line}${eol}"
  fi

  local start_idx=0
  if [ "$compact" -eq 1 ] && [ "$max_cli" -gt 0 ] && [ "$TUI_FOCUSED_IDX" -ge "$max_cli" ]; then
    start_idx=$((TUI_FOCUSED_IDX - max_cli + 1))
  fi

  local i rail badge_col code st_col st_sym mark drawn=0
  for i in 0 1 2 3 4 5 6 7; do
    if [ "$i" -lt "$start_idx" ] || [ "$drawn" -ge "$max_cli" ]; then
      continue
    fi
    drawn=$((drawn + 1))
    code="${CLI_CODES[$i]}"
    if [ "$i" -eq "$TUI_FOCUSED_IDX" ]; then
      rail="${UI_HOT}${rail_glyph}${UI_RST}"
    else
      rail=" "
    fi
    if [ "${CLI_SELECTED[$i]}" = "1" ]; then
      badge_col="$(_badge_for_idx "$i")"
      if [ "$use_ascii" -eq 1 ]; then
        mark="[x]"
      else
        mark="${UI_PRI}[x]${UI_RST}"
      fi
    else
      badge_col="$BADGE_OFF"
      if [ "$use_ascii" -eq 1 ]; then
        mark="[ ]"
      else
        mark="${UI_MUTED}[ ]${UI_RST}"
      fi
    fi
    case "${CLI_STATUS[$i]}" in
      synced)
        st_col="$UI_OK"; if [ "$use_ascii" -eq 1 ]; then st_sym="+"; else st_sym="●"; fi
        ;;
      update)
        st_col="$UI_WARN"; if [ "$use_ascii" -eq 1 ]; then st_sym="^"; else st_sym="↑"; fi
        ;;
      *)
        st_col="$UI_DIM"; if [ "$use_ascii" -eq 1 ]; then st_sym="-"; else st_sym="○"; fi
        ;;
    esac
    if [ "$use_ascii" -eq 1 ]; then
      printf -v line '  %s %s [%s] %-15.15s %-9.9s %s %-11.11s %-20.20s' \
        "$rail" "$mark" "$code" "${CLI_NAMES[$i]}" "${CLI_VERS[$i]}" "$st_sym" "${CLI_STATUS_TEXT[$i]}" "${CLI_DESC[$i]}"
    else
      printf -v line '  %s %s %s %s %s %s%-15.15s%s %s%-9.9s%s %s%s %-11.11s%s %s%-20.20s%s' \
        "$rail" "$mark" \
        "$badge_col" "$code" "$UI_RST" \
        "$UI_FG" "${CLI_NAMES[$i]}" "$UI_RST" \
        "$UI_DIM" "${CLI_VERS[$i]}" "$UI_RST" \
        "$st_col" "$st_sym" "${CLI_STATUS_TEXT[$i]}" "$UI_RST" \
        "$UI_MUTED" "${CLI_DESC[$i]}" "$UI_RST"
    fi
    buf="${buf}${line}${eol}"
  done

  local f_state="SKIPPED - Space to include"
  local f_state_col="$UI_MUTED"
  if [ "${CLI_SELECTED[$TUI_FOCUSED_IDX]}" = "1" ]; then
    f_state="INCLUDED - Space to skip"
    f_state_col="$UI_OK"
  fi

  local row_act row_ctl exit_lbl="F10/Ctrl+D/C/Esc/q"
  [ "$use_ascii" -eq 1 ] && exit_lbl="F10/^D/^C/Esc/q"
  row_act="  $(_tui_keycap dim "F1" "Help") $(_tui_keycap pri "F2" "Dry-Run") $(_tui_keycap dim "F4" "Update") $(_tui_keycap dim "F5" "Verify") $(_tui_keycap dim "F6" "Rollback") $(_tui_keycap dim "F7" "Theme") $(_tui_keycap dim "F8" "Pause")"
  row_ctl="  $(_tui_keycap dim "$arrow_lbl" "Move") $(_tui_keycap dim "Space" "Toggle") $(_tui_keycap pri "Enter" "Sync") $(_tui_keycap hot "F9/Ctrl+X" "Kill") $(_tui_keycap dim "$exit_lbl" "Exit")"

  if [ "$compact" -eq 1 ]; then
    if [ -n "$TUI_NOTICE" ]; then
      printf -v line '  %s! %s%s' "$UI_WARN" "$TUI_NOTICE" "$UI_RST"
    else
      printf -v line '  %sFocused:%s %s %s(%d/8)%s - %.46s' \
        "$UI_MUTED" "$UI_RST" "${CLI_NAMES[$TUI_FOCUSED_IDX]}" \
        "$UI_DIM" "$sel_count" "$UI_RST" "${CLI_DETAIL[$TUI_FOCUSED_IDX]}"
    fi
    buf="${buf}${line}${eol}"
    if [ "$rows" -lt 12 ]; then
      line="  $(_tui_keycap dim "F1" "Help") $(_tui_keycap pri "Enter" "Sync") $(_tui_keycap hot "F9/Ctrl+X" "Kill") $(_tui_keycap dim "F10/Ctrl+D/C/q" "Exit")"
      buf="${buf}${line}"$'\033[K\033[J\033[?2026l'
    else
      buf="${buf}${row_act}${eol}${row_ctl}"$'\033[K\033[J\033[?2026l'
    fi
  else
    buf="${buf}  ${div}${eol}"
    printf -v line '  %sFocused:%s %s%s%s  %s[%s]%s  %s(%d/8 selected)%s' \
      "$UI_MUTED" "$UI_RST" \
      "$UI_FG" "${CLI_NAMES[$TUI_FOCUSED_IDX]}" "$UI_RST" \
      "$f_state_col" "$f_state" "$UI_RST" \
      "$UI_DIM" "$sel_count" "$UI_RST"
    buf="${buf}${line}${eol}"

    printf -v line '  %sScope:%s   %s%s%s' \
      "$UI_MUTED" "$UI_RST" "$UI_DIM" "${CLI_DETAIL[$TUI_FOCUSED_IDX]}" "$UI_RST"
    buf="${buf}${line}${eol}"

    if [ -n "$TUI_NOTICE" ]; then
      printf -v line '  %sNotice:%s  %s%s%s' \
        "$UI_WARN" "$UI_RST" "$UI_WARN" "$TUI_NOTICE" "$UI_RST"
    elif [ "$sel_count" -gt 0 ]; then
      printf -v line '  %sNext:%s    Press %sEnter%s to sync %d CLIs · %sF2%s dry-run first · %sF1%s help' \
        "$UI_MUTED" "$UI_RST" "$UI_PRI" "$UI_RST" "$sel_count" "$UI_PRI" "$UI_RST" "$UI_DIM" "$UI_RST"
    else
      printf -v line '  %sNext:%s    Press %sSpace%s to select at least 1 CLI before syncing' \
        "$UI_WARN" "$UI_RST" "$UI_PRI" "$UI_RST"
    fi
    buf="${buf}${line}${eol}"
    buf="${buf}  ${div}${eol}"
    buf="${buf}${row_act}${eol}"
    buf="${buf}${row_ctl}"$'\033[K\033[J\033[?2026l'
  fi

  printf '%s' "$buf"
}

_tui_draw_help() {
  local os_name="$1"
  local use_ascii=0
  [ "$TUI_COLOR_MODE" = "ascii" ] && use_ascii=1
  local div
  div="$(_tui_divider "$use_ascii")"
  local eol=$'\033[K\n'
  local buf=$'\033[?2026h\033[H'
  local line

  printf -v line '  %s%sai-sync v2.0 - Help & Shortcut Reference%s  %s(%s)%s' \
    "$UI_PRI" "$UI_BOLD" "$UI_RST" "$UI_MUTED" "$os_name" "$UI_RST"
  buf="${buf}${line}${eol}"
  buf="${buf}  ${div}${eol}"

  printf -v line '  %sHow ai-sync works (3 safe steps):%s' "$UI_FG" "$UI_RST"
  buf="${buf}${line}${eol}"
  printf -v line '  %s1.%s Pick CLIs with Up/Down + Space (VS Code and OpenClaw are opt-in).' "$UI_HOT" "$UI_RST"
  buf="${buf}${line}${eol}"
  printf -v line '  %s2.%s Press F2 to preview safely, or Enter to merge + snapshot backup.' "$UI_HOT" "$UI_RST"
  buf="${buf}${line}${eol}"
  printf -v line '  %s3.%s Press F5 to run 12 checks, or F6 to inspect & restore snapshots.' "$UI_HOT" "$UI_RST"
  buf="${buf}${line}${eol}"
  buf="${buf}  ${div}${eol}"

  printf -v line '  %sNavigation & Selection%s' "$UI_PRI" "$UI_RST"
  buf="${buf}${line}${eol}"
  buf="${buf}    Up/Down or j/k   Move highlight rail across CLIs${eol}"
  buf="${buf}    Space            Include [x] or skip [ ] the highlighted CLI${eol}"
  buf="${buf}    F3 or a          Toggle pure ASCII / monochrome display${eol}"

  printf -v line '  %sWorkflow Actions%s' "$UI_PRI" "$UI_RST"
  buf="${buf}${line}${eol}"
  buf="${buf}    Enter            Sync selected CLIs (atomic merge + backup)${eol}"
  buf="${buf}    F2 or d          Dry-run preview (shows changes, writes nothing)${eol}"
  buf="${buf}    F4 or u          Check bundle updates (git pull / remote tarball)${eol}"
  buf="${buf}    F5 or v          Run 12-check verification suite${eol}"
  buf="${buf}    F6 or b          List rollback snapshots & restore command${eol}"

  printf -v line '  %sDisplay%s' "$UI_PRI" "$UI_RST"
  buf="${buf}${line}${eol}"
  buf="${buf}    F7 or t          Cycle theme (cobalt-rose / rose-cobalt / slate-duo)${eol}"
  buf="${buf}    F8 or p          Pause or resume 3D-Spin Kitsune (4 FPS)${eol}"

  printf -v line '  %sExit & Force-Kill Shortcuts%s' "$UI_HOT" "$UI_RST"
  buf="${buf}${line}${eol}"
  buf="${buf}    F9 or Ctrl+X     Force-kill / Abort immediately (exit code 130)${eol}"
  buf="${buf}    F10, F12, Esc,   Exit cleanly without making changes (exit code 0)${eol}"
  buf="${buf}    Ctrl+D, Ctrl+C, q${eol}"

  buf="${buf}  ${div}${eol}"
  line="  $(_tui_keycap pri "F1/Esc" "Close help")  $(_tui_keycap hot "F9/Ctrl+X" "Kill (130)")  $(_tui_keycap dim "F10/F12/Ctrl+D/C/q" "Exit (0)")"
  buf="${buf}${line}"$'\033[K\033[J\033[?2026l'
  printf '%s' "$buf"
}

_tui_update_meta_only() {
  local os_name="${1:-linux}"
  [ "$TUI_HELP_OPEN" -eq 1 ] && return 0
  local meta_txt
  meta_txt="$(_tui_meta_text "$os_name")"
  printf '\033[?2026h\033[1;43H%s%s%s\033[K\033[?2026l' "$UI_MUTED" "$meta_txt" "$UI_RST"
}

_tui_update_kitsune_only() {
  local os_name="${1:-linux}"
  if [ "$TUI_HELP_OPEN" -eq 1 ] || [ "$TUI_PLAYING" -eq 0 ] || [ "$TUI_ANIM_MODE" = "static" ]; then
    return 0
  fi
  local fbase=$((TUI_FRAME_IDX * 4))
  local meta_txt
  meta_txt="$(_tui_meta_text "$os_name")"
  local buf
  printf -v buf '\033[?2026h\033[1;3H%s\033[2;3H%s\033[3;3H%s\033[4;3H%s\033[1;43H%s%s%s\033[K\033[?2026l' \
    "${KITSUNE_LINES[$((fbase + 0))]}" \
    "${KITSUNE_LINES[$((fbase + 1))]}" \
    "${KITSUNE_LINES[$((fbase + 2))]}" \
    "${KITSUNE_LINES[$((fbase + 3))]}" \
    "$UI_MUTED" "$meta_txt" "$UI_RST"
  printf '%s' "$buf"
}

_tui_decode_csi() {
  local seq="$1"
  case "$seq" in
    "A") _TUI_KEY="UP" ;;
    "B") _TUI_KEY="DOWN" ;;
    "11~"|"[A") _TUI_KEY="F1" ;;
    "12~"|"[B") _TUI_KEY="F2" ;;
    "13~"|"[C") _TUI_KEY="F3" ;;
    "14~"|"[D") _TUI_KEY="F4" ;;
    "15~"|"[E") _TUI_KEY="F5" ;;
    "17~") _TUI_KEY="F6" ;;
    "18~") _TUI_KEY="F7" ;;
    "19~") _TUI_KEY="F8" ;;
    "20~") _TUI_KEY="F9" ;;
    "21~") _TUI_KEY="F10" ;;
    "23~") _TUI_KEY="F11" ;;
    "24~") _TUI_KEY="F12" ;;
    *) _TUI_KEY="OTHER" ;;
  esac
}

_tui_decode_ss3() {
  local ch="$1"
  case "$ch" in
    "P") _TUI_KEY="F1" ;;
    "Q") _TUI_KEY="F2" ;;
    "R") _TUI_KEY="F3" ;;
    "S") _TUI_KEY="F4" ;;
    "A") _TUI_KEY="UP" ;;
    "B") _TUI_KEY="DOWN" ;;
    *) _TUI_KEY="OTHER" ;;
  esac
}

_tui_read_key() {
  # Normalizes input into explicit tokens:
  # TIMEOUT | EOF | ENTER | ESC | UP | DOWN | F1..F12 | CTRL_C | CTRL_D | CTRL_X | char
  _TUI_KEY="TIMEOUT"
  _TUI_EOF=0
  local k="" seq1="" seq2="" acc="" ch="" i=0 rc=0

  if [ "${BASH_VERSINFO[0]}" -ge 4 ]; then
    IFS= read -rsn1 -t 0.25 k 2>/dev/null || rc=$?
    if [ "$rc" -gt 128 ]; then
      _TUI_KEY="TIMEOUT"
      return 0
    elif [ "$rc" -ne 0 ]; then
      _TUI_EOF=1
      _TUI_KEY="EOF"
      return 0
    fi
    if [ -z "$k" ] || [ "$k" = $'\r' ] || [ "$k" = $'\n' ]; then
      _TUI_KEY="ENTER"
      return 0
    fi
    case "$k" in
      $'\003') _TUI_KEY="CTRL_C"; return 0 ;;
      $'\004') _TUI_KEY="CTRL_D"; return 0 ;;
      $'\030') _TUI_KEY="CTRL_X"; return 0 ;;
      $'\033')
        rc=0
        IFS= read -rsn1 -t 0.04 seq1 2>/dev/null || rc=$?
        if [ "$rc" -ne 0 ] || [ -z "$seq1" ]; then
          _TUI_KEY="ESC"
          return 0
        fi
        if [ "$seq1" = "O" ]; then
          rc=0
          IFS= read -rsn1 -t 0.04 seq2 2>/dev/null || rc=$?
          if [ "$rc" -eq 0 ] && [ -n "$seq2" ]; then
            _tui_decode_ss3 "$seq2"
          else
            _TUI_KEY="ESC"
          fi
          return 0
        fi
        if [ "$seq1" = "[" ]; then
          acc=""
          while [ "$i" -lt 6 ]; do
            i=$((i + 1))
            rc=0
            ch=""
            IFS= read -rsn1 -t 0.04 ch 2>/dev/null || rc=$?
            if [ "$rc" -ne 0 ] || [ -z "$ch" ]; then
              break
            fi
            acc="${acc}${ch}"
            case "$ch" in
              [a-zA-Z~])
                if [ "$acc" != "[" ]; then
                  break
                fi
                ;;
            esac
          done
          _tui_decode_csi "$acc"
          return 0
        fi
        _TUI_KEY="ESC"
        return 0
        ;;
      *)
        _TUI_KEY="$k"
        return 0
        ;;
    esac
  else
    # Bash 3.2 (macOS): stty min 0 time 3 waits ~0.3s; sentinel distinguishes newline vs timeout
    if [ ! -t 0 ]; then
      _TUI_EOF=1
      _TUI_KEY="EOF"
      return 0
    fi
    local raw=""
    raw="$(dd bs=1 count=1 2>/dev/null; printf '.')" || { _TUI_EOF=1; _TUI_KEY="EOF"; return 0; }
    k="${raw%.}"
    if [ -z "$k" ]; then
      _TUI_KEY="TIMEOUT"
      return 0
    fi
    if [ "$k" = $'\r' ] || [ "$k" = $'\n' ]; then
      _TUI_KEY="ENTER"
      return 0
    fi
    case "$k" in
      $'\003') _TUI_KEY="CTRL_C"; return 0 ;;
      $'\004') _TUI_KEY="CTRL_D"; return 0 ;;
      $'\030') _TUI_KEY="CTRL_X"; return 0 ;;
      $'\033')
        raw="$(dd bs=1 count=1 2>/dev/null; printf '.')" || raw="."
        seq1="${raw%.}"
        if [ -z "$seq1" ]; then
          _TUI_KEY="ESC"
          return 0
        fi
        if [ "$seq1" = "O" ]; then
          raw="$(dd bs=1 count=1 2>/dev/null; printf '.')" || raw="."
          seq2="${raw%.}"
          _tui_decode_ss3 "$seq2"
          return 0
        fi
        if [ "$seq1" = "[" ]; then
          acc=""
          while [ "$i" -lt 6 ]; do
            i=$((i + 1))
            raw="$(dd bs=1 count=1 2>/dev/null; printf '.')" || raw="."
            ch="${raw%.}"
            [ -z "$ch" ] && break
            acc="${acc}${ch}"
            case "$ch" in
              [a-zA-Z~])
                if [ "$acc" != "[" ]; then
                  break
                fi
                ;;
            esac
          done
          _tui_decode_csi "$acc"
          return 0
        fi
        _TUI_KEY="ESC"
        return 0
        ;;
      *)
        _TUI_KEY="$k"
        return 0
        ;;
    esac
  fi
}

tui_run() {
  local os_name="$1"
  TUI_ACTION="quit"
  TUI_HELP_OPEN=0
  TUI_NOTICE=""
  _TUI_RESIZED=0
  _TUI_EOF=0
  if [ "$TUI_ANIM_MODE" = "static" ]; then
    TUI_PLAYING=0
  fi
  kitsune_prebake "$TUI_ANIM_MODE" "$TUI_THEME" "$TUI_COLOR_MODE"

  TUI_SAVED_STTY="$(stty -g 2>/dev/null || true)"
  TUI_ACTIVE=1
  trap 'tui_cleanup' EXIT
  trap 'tui_cleanup; exit 130' INT TERM
  trap '_TUI_RESIZED=1' WINCH
  if [ "${BASH_VERSINFO[0]}" -ge 4 ]; then
    stty -echo -icanon -isig intr undef min 1 time 0 2>/dev/null || true
  else
    stty -echo -icanon -isig intr undef min 0 time 3 2>/dev/null || true
  fi
  # Enter alternate screen ONCE; clear screen only on initial entry.
  printf '\033[?1049h\033[?25l\033[2J\033[H'

  _tui_draw_all "$os_name"

  while :; do
    if [ "$_TUI_RESIZED" -eq 1 ]; then
      _TUI_RESIZED=0
      if [ "$TUI_HELP_OPEN" -eq 1 ]; then
        _tui_draw_help "$os_name"
      else
        _tui_draw_all "$os_name"
      fi
    fi

    _tui_read_key
    if [ "$_TUI_EOF" -eq 1 ]; then
      TUI_ACTION="quit"
      break
    fi

    if [ "$TUI_HELP_OPEN" -eq 1 ]; then
      case "$_TUI_KEY" in
        "F9"|"CTRL_X")
          TUI_ACTION="kill"
          break
          ;;
        "F10"|"F12"|"CTRL_C"|"CTRL_D"|"q"|"Q")
          TUI_ACTION="quit"
          break
          ;;
        "TIMEOUT")
          ;;
        *)
          TUI_HELP_OPEN=0
          _tui_draw_all "$os_name"
          ;;
      esac
      continue
    fi

    case "$_TUI_KEY" in
      "F9"|"CTRL_X")
        TUI_ACTION="kill"
        break
        ;;
      "F10"|"F12"|"CTRL_C"|"CTRL_D"|"ESC"|"q"|"Q")
        TUI_ACTION="quit"
        break
        ;;
      "F1"|"?"|"h"|"H")
        TUI_HELP_OPEN=1
        _tui_draw_help "$os_name"
        ;;
      "UP"|"k"|"K")
        TUI_FOCUSED_IDX=$(( (TUI_FOCUSED_IDX + CLI_COUNT - 1) % CLI_COUNT ))
        TUI_NOTICE=""
        _tui_draw_all "$os_name"
        ;;
      "DOWN"|"j"|"J")
        TUI_FOCUSED_IDX=$(( (TUI_FOCUSED_IDX + 1) % CLI_COUNT ))
        TUI_NOTICE=""
        _tui_draw_all "$os_name"
        ;;
      " ")
        if [ "${CLI_SELECTED[$TUI_FOCUSED_IDX]}" = "1" ]; then
          CLI_SELECTED[$TUI_FOCUSED_IDX]=0
        else
          CLI_SELECTED[$TUI_FOCUSED_IDX]=1
        fi
        TUI_NOTICE=""
        _tui_draw_all "$os_name"
        ;;
      "ENTER")
        if [ "$(cli_selected_count)" -eq 0 ]; then
          TUI_NOTICE="Select at least 1 CLI with Space first (or press F10/Ctrl+D to exit)."
          _tui_draw_all "$os_name"
        else
          TUI_ACTION="sync"
          break
        fi
        ;;
      "F2"|"d"|"D")
        if [ "$(cli_selected_count)" -eq 0 ]; then
          TUI_NOTICE="Select at least 1 CLI with Space before running dry-run preview."
          _tui_draw_all "$os_name"
        else
          TUI_ACTION="dry-run"
          break
        fi
        ;;
      "F3"|"a"|"A")
        if [ "$TUI_COLOR_MODE" = "ascii" ]; then
          TUI_COLOR_MODE="$(detect_color_mode 0)"
        else
          TUI_COLOR_MODE="ascii"
        fi
        kitsune_prebake "$TUI_ANIM_MODE" "$TUI_THEME" "$TUI_COLOR_MODE"
        _tui_draw_all "$os_name"
        ;;
      "F4"|"u"|"U")
        TUI_ACTION="update"
        break
        ;;
      "F5"|"v"|"V")
        TUI_ACTION="verify"
        break
        ;;
      "F6"|"b"|"B")
        TUI_ACTION="rollback"
        break
        ;;
      "F7"|"t"|"T")
        TUI_THEME="$(kitsune_cycle_theme "$TUI_THEME")"
        kitsune_prebake "$TUI_ANIM_MODE" "$TUI_THEME" "$TUI_COLOR_MODE"
        _tui_draw_all "$os_name"
        ;;
      "F8"|"p"|"P")
        if [ "$TUI_ANIM_MODE" != "static" ]; then
          if [ "$TUI_PLAYING" -eq 1 ]; then TUI_PLAYING=0; else TUI_PLAYING=1; fi
          _tui_update_meta_only "$os_name"
        fi
        ;;
      "TIMEOUT")
        if [ "$TUI_PLAYING" -eq 1 ] && [ "$TUI_ANIM_MODE" != "static" ]; then
          TUI_FRAME_IDX=$(( (TUI_FRAME_IDX + 1) % 8 ))
          _tui_update_kitsune_only "$os_name"
        fi
        ;;
    esac
  done

  tui_cleanup
  trap - EXIT INT TERM WINCH
}

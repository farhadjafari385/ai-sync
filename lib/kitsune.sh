#!/usr/bin/env bash
# 3D-Spin Kitsune (8x8 pixels = 8x4 TrueColor half-block cells) & dual-ink palette engine.
# Zero Claude icon, zero Nerd Font dependency, zero emoji chrome.
# Strictly Bash 3.2 compatible (indexed arrays only, zero subshells per frame).

ANIM_MODES="3d-spin static"

# Centered Y-axis 3D turntable matrices (width progression: 8 -> 6 -> 2 -> 6 -> 8 -> 6 -> 2 -> 6)
KITSUNE_F0="c......r cc....rr cicCRrwr cCwCRwRr ccCCRRrr .cciwrr. ..cCRr.. ...iw..."
SPIN_F1=".c....r. .cc..rr. .cicCRr. .cCwCwr. .ccCCRr. ..ciwr.. ..cCRr.. ...iw..."
SPIN_F2="...cr... ...cr... ...iR... ...CR... ...cR... ...ir... ...CR... ...iw..."
SPIN_F3=".r....c. .rr..cc. .rRCcic. .rwCwCc. .rRCCcc. ..rwic.. ..rRCc.. ...wi..."
SPIN_F4="r......c rr....cc rwrRCcic rRwRCwCc rrRRCCcc .rrwicc. ..rRCc.. ...wi..."
SPIN_F5=".r....c. .rr..cc. .rwrRCc. .rRwRwc. .rrRRCc. ..rwic.. ..rRCc.. ...wi..."
SPIN_F6="...rc... ...rc... ...wC... ...RC... ...rC... ...wc... ...RC... ...wi..."
SPIN_F7=".c....r. .cc..rr. .cCRrwr. .cwRwRr. .cCRRRr. ..ciwr.. ..cCRr.. ...iw..."

# Pre-baked UI ANSI escape sequences
UI_PRI=""
UI_HOT=""
UI_OK=""
UI_WARN=""
UI_DIM=""
UI_MUTED=""
UI_FG=""
UI_RST=""
UI_BOLD=""
UI_KEY=""
UI_KEY_HOT=""
UI_KEY_DIM=""

# BadgeANSI escapes (2-char colored badges CL, CX, AG, CR, OC, T3, VS, OW)
BADGE_CL=""
BADGE_CX=""
BADGE_AG=""
BADGE_CR=""
BADGE_OC=""
BADGE_T3=""
BADGE_VS=""
BADGE_OW=""
BADGE_OFF=""

# Pre-baked frames (8 frames * 4 rows = 32 entries) + ASCII frames (8 entries)
KITSUNE_LINES=()
KITSUNE_ASCII_FRAMES=()
SPINNER_FRAMES=()

kitsune_load_palette() {
  local theme="$1"
  local color_mode="$2"

  if [ "$color_mode" = "ascii" ]; then
    UI_PRI=""; UI_HOT=""; UI_OK=""; UI_WARN=""; UI_DIM=""; UI_MUTED=""; UI_FG=""; UI_RST=""; UI_BOLD=""
    UI_KEY=""; UI_KEY_HOT=""; UI_KEY_DIM=""
    PX_C=""; PX_c=""; PX_i=""; PX_R=""; PX_r=""; PX_w=""
    BADGE_CL="["; BADGE_CX="["; BADGE_AG="["; BADGE_CR="["; BADGE_OC="["; BADGE_T3="["; BADGE_VS="["; BADGE_OW="["; BADGE_OFF="["
    return 0
  fi

  UI_RST=$'\033[0m'
  UI_BOLD=$'\033[1m'

  if [ "$color_mode" = "truecolor" ]; then
    case "$theme" in
      rose-cobalt)
        PX_C="184;41;92"; PX_c="244;93;139"; PX_i="255;214;229"
        PX_R="42;92;199"; PX_r="91;155;255"; PX_w="179;212;255"
        UI_PRI=$'\033[38;2;244;93;139m'
        UI_HOT=$'\033[38;2;91;155;255m'
        UI_KEY=$'\033[48;2;184;41;92;38;2;248;250;252;1m'
        UI_KEY_HOT=$'\033[48;2;42;92;199;38;2;248;250;252;1m'
        ;;
      slate-duo)
        PX_C="61;98;150"; PX_c="122;168;235"; PX_i="200;222;250"
        PX_R="154;69;98"; PX_r="227;124;157"; PX_w="247;202;217"
        UI_PRI=$'\033[38;2;122;168;235m'
        UI_HOT=$'\033[38;2;227;124;157m'
        UI_KEY=$'\033[48;2;61;98;150;38;2;248;250;252;1m'
        UI_KEY_HOT=$'\033[48;2;154;69;98;38;2;248;250;252;1m'
        ;;
      *)
        PX_C="42;92;199"; PX_c="91;155;255"; PX_i="179;212;255"
        PX_R="184;41;92"; PX_r="244;93;139"; PX_w="255;214;229"
        UI_PRI=$'\033[38;2;91;155;255m'
        UI_HOT=$'\033[38;2;244;93;139m'
        UI_KEY=$'\033[48;2;42;92;199;38;2;248;250;252;1m'
        UI_KEY_HOT=$'\033[48;2;184;41;92;38;2;248;250;252;1m'
        ;;
    esac
    UI_KEY_DIM=$'\033[48;2;51;65;85;38;2;241;245;249;1m'
    UI_OK=$'\033[38;2;74;222;128m'
    UI_WARN=$'\033[38;2;251;191;36m'
    UI_DIM=$'\033[38;2;148;163;184m'
    UI_MUTED=$'\033[38;2;100;116;139m'
    UI_FG=$'\033[38;2;241;245;249m'

    BADGE_CL=$'\033[48;2;42;92;199;38;2;248;250;252;1m'
    BADGE_CX=$'\033[48;2;29;114;96;38;2;248;250;252;1m'
    BADGE_AG=$'\033[48;2;184;41;92;38;2;248;250;252;1m'
    BADGE_CR=$'\033[48;2;91;104;148;38;2;248;250;252;1m'
    BADGE_OC=$'\033[48;2;130;74;142;38;2;248;250;252;1m'
    BADGE_T3=$'\033[48;2;194;65;108;38;2;248;250;252;1m'
    BADGE_VS=$'\033[48;2;37;99;170;38;2;248;250;252;1m'
    BADGE_OW=$'\033[48;2;120;85;110;38;2;248;250;252;1m'
    BADGE_OFF=$'\033[48;2;51;65;85;38;2;148;163;184;1m'
  else
    # 256-color fallback (75 / 174 / 68)
    case "$theme" in
      rose-cobalt)
        PX_C="125"; PX_c="174"; PX_i="225"
        PX_R="26"; PX_r="75"; PX_w="153"
        UI_PRI=$'\033[38;5;174m'
        UI_HOT=$'\033[38;5;75m'
        UI_KEY=$'\033[48;5;125;38;5;255;1m'
        UI_KEY_HOT=$'\033[48;5;26;38;5;255;1m'
        ;;
      slate-duo)
        PX_C="67"; PX_c="68"; PX_i="189"
        PX_R="132"; PX_r="174"; PX_w="225"
        UI_PRI=$'\033[38;5;68m'
        UI_HOT=$'\033[38;5;174m'
        UI_KEY=$'\033[48;5;67;38;5;255;1m'
        UI_KEY_HOT=$'\033[48;5;132;38;5;255;1m'
        ;;
      *)
        PX_C="26"; PX_c="75"; PX_i="153"
        PX_R="125"; PX_r="174"; PX_w="225"
        UI_PRI=$'\033[38;5;75m'
        UI_HOT=$'\033[38;5;174m'
        UI_KEY=$'\033[48;5;26;38;5;255;1m'
        UI_KEY_HOT=$'\033[48;5;125;38;5;255;1m'
        ;;
    esac
    UI_KEY_DIM=$'\033[48;5;238;38;5;255;1m'
    UI_OK=$'\033[38;5;78m'
    UI_WARN=$'\033[38;5;214m'
    UI_DIM=$'\033[38;5;249m'
    UI_MUTED=$'\033[38;5;244m'
    UI_FG=$'\033[38;5;255m'

    BADGE_CL=$'\033[48;5;26;38;5;255;1m'
    BADGE_CX=$'\033[48;5;29;38;5;255;1m'
    BADGE_AG=$'\033[48;5;125;38;5;255;1m'
    BADGE_CR=$'\033[48;5;61;38;5;255;1m'
    BADGE_OC=$'\033[48;5;97;38;5;255;1m'
    BADGE_T3=$'\033[48;5;161;38;5;255;1m'
    BADGE_VS=$'\033[48;5;32;38;5;255;1m'
    BADGE_OW=$'\033[48;5;95;38;5;255;1m'
    BADGE_OFF=$'\033[48;5;238;38;5;249;1m'
  fi
}

_px_code() {
  case "$1" in
    C) _PX="$PX_C" ;;
    c) _PX="$PX_c" ;;
    i) _PX="$PX_i" ;;
    R) _PX="$PX_R" ;;
    r) _PX="$PX_r" ;;
    w) _PX="$PX_w" ;;
    *) _PX="" ;;
  esac
}

_encode_frame_rows() {
  # Encodes an 8x8 space-separated grid into 4 lines of half-block ANSI strings.
  local fidx="$1"
  local grid_str="$2"
  local color_mode="$3"
  local rows=($grid_str)
  local pair top_row bot_row x tc bc line tcode bcode base

  for pair in 0 1 2 3; do
    top_row="${rows[$((pair * 2))]}"
    bot_row="${rows[$((pair * 2 + 1))]}"
    line=""
    for x in 0 1 2 3 4 5 6 7; do
      tc="${top_row:$x:1}"
      bc="${bot_row:$x:1}"
      _px_code "$tc"; tcode="$_PX"
      _px_code "$bc"; bcode="$_PX"
      if [ -z "$tcode" ] && [ -z "$bcode" ]; then
        line="${line}${UI_RST} "
      elif [ "$color_mode" = "truecolor" ]; then
        if [ -n "$tcode" ] && [ -n "$bcode" ]; then
          line="${line}"$'\033'"[38;2;${tcode};48;2;${bcode}m▀"
        elif [ -n "$tcode" ]; then
          line="${line}"$'\033'"[49;38;2;${tcode}m▀"
        else
          line="${line}"$'\033'"[49;38;2;${bcode}m▄"
        fi
      else
        if [ -n "$tcode" ] && [ -n "$bcode" ]; then
          line="${line}"$'\033'"[38;5;${tcode};48;5;${bcode}m▀"
        elif [ -n "$tcode" ]; then
          line="${line}"$'\033'"[49;38;5;${tcode}m▀"
        else
          line="${line}"$'\033'"[49;38;5;${bcode}m▄"
        fi
      fi
    done
    base=$((fidx * 4 + pair))
    KITSUNE_LINES[$base]="${line}${UI_RST}"
  done
}

kitsune_prebake() {
  local mode="${1:-3d-spin}"
  local theme="${2:-cobalt-rose}"
  local color_mode="${3:-truecolor}"

  kitsune_load_palette "$theme" "$color_mode"
  KITSUNE_LINES=()

  if [ "$color_mode" = "ascii" ]; then
    SPINNER_FRAMES=("|" "/" "-" "\\")
  else
    SPINNER_FRAMES=("⠋" "⠙" "⠹" "⠸" "⠼" "⠴" "⠦" "⠧" "⠇" "⠏")
  fi

  local f0 f1 f2 f3 f4 f5 f6 f7
  case "$mode" in
    static)
      KITSUNE_ASCII_FRAMES=('/\' '/\' '/\' '/\' '/\' '/\' '/\' '/\')
      f0="$KITSUNE_F0"; f1="$KITSUNE_F0"; f2="$KITSUNE_F0"; f3="$KITSUNE_F0"
      f4="$KITSUNE_F0"; f5="$KITSUNE_F0"; f6="$KITSUNE_F0"; f7="$KITSUNE_F0"
      ;;
    *)
      KITSUNE_ASCII_FRAMES=('/\' '/|' '||' '|\' '\/' '\|' '||' '|/')
      f0="$KITSUNE_F0"; f1="$SPIN_F1"; f2="$SPIN_F2"; f3="$SPIN_F3"
      f4="$SPIN_F4"; f5="$SPIN_F5"; f6="$SPIN_F6"; f7="$SPIN_F7"
      ;;
  esac

  if [ "$color_mode" = "ascii" ]; then
    local idx
    for idx in 0 1 2 3 4 5 6 7; do
      KITSUNE_LINES[$((idx * 4 + 0))]="        "
      KITSUNE_LINES[$((idx * 4 + 1))]="  ${KITSUNE_ASCII_FRAMES[$idx]}    "
      KITSUNE_LINES[$((idx * 4 + 2))]=" [FOX]  "
      KITSUNE_LINES[$((idx * 4 + 3))]="        "
    done
    return 0
  fi

  _encode_frame_rows 0 "$f0" "$color_mode"
  _encode_frame_rows 1 "$f1" "$color_mode"
  _encode_frame_rows 2 "$f2" "$color_mode"
  _encode_frame_rows 3 "$f3" "$color_mode"
  _encode_frame_rows 4 "$f4" "$color_mode"
  _encode_frame_rows 5 "$f5" "$color_mode"
  _encode_frame_rows 6 "$f6" "$color_mode"
  _encode_frame_rows 7 "$f7" "$color_mode"
}

kitsune_cycle_theme() {
  case "$1" in
    cobalt-rose) echo "rose-cobalt" ;;
    rose-cobalt) echo "slate-duo" ;;
    *) echo "cobalt-rose" ;;
  esac
}

/** Font Awesome Free 6.7.2 Solid. The local webfont is embedded in the offline build.
 * Keep decorative glyphs out of accessible names, copied text and search results. */
interface IconProps {
  size?: number;
  className?: string;
}
function make(symbol: string, name: string) {
  return function FaIcon({ size = 20, className = "" }: IconProps) {
    return (
      <i
        aria-hidden="true"
        className={"fa-glyph fa-" + name + " " + className}
        data-symbol={symbol}
        style={{ fontSize: size * 0.88 }}
      />
    );
  };
}

export const IconUpload = make("\ue09a", "arrow-up-from-bracket");
export const IconArchive = make("\uf187", "box-archive");
export const IconChat = make("\uf27a", "message");
export const IconChats = make("\uf086", "comments");
export const IconSearch = make("\uf002", "magnifying-glass");
export const IconImage = make("\uf03e", "image");
export const IconVideo = make("\uf03d", "video");
export const IconAudio = make("\uf130", "microphone");
export const IconDoc = make("\uf15c", "file-lines");
export const IconSticker = make("\uf249", "note-sticky");
export const IconUsers = make("\uf0c0", "users");
export const IconGear = make("\uf013", "gear");
export const IconDownload = make("\uf019", "download");
export const IconClose = make("\uf00d", "xmark");
export const IconCheck = make("\uf00c", "check");
export const IconAlert = make("\uf071", "triangle-exclamation");
export const IconInfo = make("\uf05a", "circle-info");
export const IconChevronLeft = make("\uf053", "chevron-left");
export const IconChevronRight = make("\uf054", "chevron-right");
export const IconAnglesDown = make("\uf103", "angles-down");
export const IconChevronDown = make("\uf078", "chevron-down");
export const IconSun = make("\uf185", "sun");
export const IconMoon = make("\uf186", "moon");
export const IconTrash = make("\uf2ed", "trash-can");
export const IconGrid = make("\uf009", "table-cells-large");
export const IconMedia = make("\uf87c", "photo-film");
export const IconFilter = make("\uf0b0", "filter");
export const IconCalendar = make("\uf073", "calendar-days");
export const IconShield = make("\uf3ed", "shield-halved");
export const IconLock = make("\uf023", "lock");
export const IconCode = make("\uf121", "code");
export const IconPlay = make("\uf04b", "play");
export const IconRefresh = make("\uf2f1", "rotate");
export const IconLayers = make("\uf5fd", "layer-group");
export const IconZoomIn = make("\uf00e", "magnifying-glass-plus");
export const IconZoomOut = make("\uf010", "magnifying-glass-minus");
export const IconLink = make("\uf0c1", "link");
export const IconSpark = make("\ue2ca", "wand-magic-sparkles");
export const IconMenu = make("\uf0c9", "bars");
export const IconArrowLeft = make("\uf060", "arrow-left");
export const IconArrowRight = make("\uf061", "arrow-right");
export const IconFileWarning = make("\ue4eb", "file-circle-exclamation");
export const IconChart = make("\ue473", "chart-simple");
export const IconBookmark = make("\uf02e", "bookmark");
export const IconMore = make("\uf141", "ellipsis");
export const IconOverflow = make("\uf142", "ellipsis-vertical");
export const IconCopy = make("\uf0c5", "copy");
export const IconBan = make("\uf05e", "ban");
export const IconEye = make("\uf06e", "eye");
export const IconEyeSlash = make("\uf070", "eye-slash");
export const IconKeyboard = make("\uf11c", "keyboard");
export const IconFolder = make("\uf07c", "folder-open");
export const IconSpinner = make("\uf110", "spinner");
export const IconUser = make("\uf007", "user");
export const IconPause = make("\uf04c", "pause");
export const IconExpand = make("\uf065", "expand");
export const IconMusic = make("\uf001", "music");

export const IconPhone = make("\uf3cd", "mobile-screen-button");
export const IconDesktop = make("\uf390", "desktop");
export const IconEmail = make("\uf0e0", "envelope");
export const IconSend = make("\uf1d8", "paper-plane");

import { config } from "@fortawesome/fontawesome-svg-core";
import "@fortawesome/fontawesome-svg-core/styles.css";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import {
  faBookmark, faEllipsis, faEllipsisVertical, faCopy, faBan,
  faEye, faEyeSlash, faKeyboard, faFolderOpen, faArrowLeft,
  faArrowRight,
  faArrowUpFromBracket,
  faBars,
  faBoxArchive,
  faCalendarDays,
  faChartSimple,
  faCheck,
  faChevronDown,
  faChevronLeft,
  faChevronRight,
  faCircleInfo,
  faCode,
  faComments,
  faDownload,
  faFileCircleExclamation,
  faFileLines,
  faFilter,
  faGear,
  faImage,
  faLayerGroup,
  faLink,
  faLock,
  faMagnifyingGlass,
  faMagnifyingGlassMinus,
  faMagnifyingGlassPlus,
  faMessage,
  faMicrophone,
  faMoon,
  faNoteSticky,
  faPhotoFilm,
  faPlay,
  faRotate,
  faShieldHalved,
  faSun,
  faTableCellsLarge,
  faTrashCan,
  faTriangleExclamation,
  faUsers,
  faVideo,
  faWandMagicSparkles,
  faXmark,
} from "@fortawesome/free-solid-svg-icons";
import type { IconDefinition } from "@fortawesome/fontawesome-svg-core";

/**
 * Interface icons: Font Awesome Free (solid family), bundled from npm.
 *
 * - One family and one sizing rule: `size` is the nominal pixel box, glyphs
 *   render at ~0.88 of it inside a fixed-width frame so columns of icons align.
 * - Icons are decorative (aria-hidden). Any icon-only control must carry its
 *   own aria-label; the icons never provide the accessible name.
 * - Font Awesome's stylesheet is imported here and auto-injection is turned
 *   off, so nothing is written to the page at runtime and no request is made.
 * - Every export name is unchanged from the previous inline-SVG set, so
 *   screens keep importing `IconX` and passing `size` / `className`.
 */
config.autoAddCss = false;

interface IconProps {
  size?: number;
  className?: string;
}

function make(icon: IconDefinition) {
  return function FaIcon({ size = 20, className }: IconProps) {
    return <FontAwesomeIcon icon={icon} fixedWidth className={className} style={{ fontSize: size * 0.88 }} aria-hidden="true" focusable="false" />;
  };
}

export const IconUpload = make(faArrowUpFromBracket);
export const IconArchive = make(faBoxArchive);
export const IconChat = make(faMessage);
export const IconChats = make(faComments);
export const IconSearch = make(faMagnifyingGlass);
export const IconImage = make(faImage);
export const IconVideo = make(faVideo);
export const IconAudio = make(faMicrophone);
export const IconDoc = make(faFileLines);
export const IconSticker = make(faNoteSticky);
export const IconUsers = make(faUsers);
export const IconGear = make(faGear);
export const IconDownload = make(faDownload);
export const IconClose = make(faXmark);
export const IconCheck = make(faCheck);
export const IconAlert = make(faTriangleExclamation);
export const IconInfo = make(faCircleInfo);
export const IconChevronLeft = make(faChevronLeft);
export const IconChevronRight = make(faChevronRight);
export const IconChevronDown = make(faChevronDown);
export const IconSun = make(faSun);
export const IconMoon = make(faMoon);
export const IconTrash = make(faTrashCan);
export const IconGrid = make(faTableCellsLarge);
export const IconMedia = make(faPhotoFilm);
export const IconFilter = make(faFilter);
export const IconCalendar = make(faCalendarDays);
export const IconShield = make(faShieldHalved);
export const IconLock = make(faLock);
export const IconCode = make(faCode);
export const IconPlay = make(faPlay);
export const IconRefresh = make(faRotate);
export const IconLayers = make(faLayerGroup);
export const IconZoomIn = make(faMagnifyingGlassPlus);
export const IconZoomOut = make(faMagnifyingGlassMinus);
export const IconLink = make(faLink);
export const IconSpark = make(faWandMagicSparkles);
export const IconMenu = make(faBars);
export const IconArrowLeft = make(faArrowLeft);
export const IconArrowRight = make(faArrowRight);
export const IconFileWarning = make(faFileCircleExclamation);
export const IconChart = make(faChartSimple);

export const IconBookmark = make(faBookmark);
export const IconMore = make(faEllipsis);
export const IconOverflow = make(faEllipsisVertical);
export const IconCopy = make(faCopy);
export const IconBan = make(faBan);

export const IconEye = make(faEye);
export const IconEyeSlash = make(faEyeSlash);
export const IconKeyboard = make(faKeyboard);
export const IconFolder = make(faFolderOpen);

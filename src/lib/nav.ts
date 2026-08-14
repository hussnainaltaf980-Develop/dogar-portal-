import type { Permission } from "./permissions";

import {
  LayoutDashboard, Users, Building2, FolderOpen, UserCog, Tag,
  Landmark, MapPin, HeartPulse, Contact, FileText, Settings,
  History, ShieldCheck, ListChecks, Wallet, SlidersHorizontal,
  type LucideIcon,
} from "lucide-react";

export type NavChild = { to: string; label: string; icon?: LucideIcon; permission?: Permission };
export type NavItem = {
  to: string;
  label: string;
  icon: LucideIcon;
  /** optional nested submenu shown as an expandable group */
  children?: NavChild[];
  permission?: Permission;
  /** search params to pass on the link (e.g. settings tab) */
};

export type NavSection = { heading: string; items: NavItem[] };

/**
 * Sidebar structure mirrors the reference portal: grouped by recruitment
 * lifecycle, with nested submenus for Users and Settings.
 */
export const NAV_SECTIONS: NavSection[] = [
  {
    heading: "Overview",
    items: [
      { to: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
      {
        to: "/users",
        label: "Users",
        icon: UserCog,
        permission: "users.read",
        children: [
          { to: "/users", label: "Manage Users", icon: Users, permission: "users.read" },
          { to: "/users?tab=history", label: "Login History", icon: History, permission: "audit.read" },
          { to: "/users?tab=roles", label: "Roles", icon: ShieldCheck, permission: "users.roles" },
        ],
      },
    ],
  },
  {
    heading: "Recruitment",
    items: [
      { to: "/clients", label: "Clients", icon: Building2, permission: "clients.read" },
      { to: "/demand-files", label: "Demand Files", icon: FolderOpen, permission: "demand.read" },
      { to: "/candidates", label: "Candidates", icon: Users, permission: "candidates.read" },
    ],
  },
  {
    heading: "Reference Data",
    items: [
      { to: "/visa-categories", label: "Visa Categories", icon: Tag, permission: "trades.read" },
      { to: "/embassies", label: "Embassies", icon: Landmark, permission: "demand.read" },
      { to: "/cities", label: "Cities", icon: MapPin, permission: "clients.read" },
      { to: "/medical-centers", label: "Medical Centers", icon: HeartPulse, permission: "candidates.read" },
      { to: "/contacts", label: "Contacts", icon: Contact, permission: "clients.read" },
    ],
  },
  {
    heading: "System",
    items: [
      { to: "/documents", label: "Documents", icon: FileText, permission: "documents.read" },
      {
        to: "/settings",
        label: "Settings",
        icon: Settings,
        permission: "settings.read",
        children: [
          { to: "/settings?tab=general", label: "General", icon: SlidersHorizontal, permission: "settings.read" },
          { to: "/settings?tab=depositors", label: "Depositors", icon: Wallet, permission: "settings.read" },
          { to: "/settings?tab=charges", label: "Service Charges", icon: ListChecks, permission: "settings.read" },
        ],
      },
    ],
  },
];

/** Flat list of all top-level destinations, handy for search/quick nav. */
export const NAV_FLAT = NAV_SECTIONS.flatMap((s) => s.items);

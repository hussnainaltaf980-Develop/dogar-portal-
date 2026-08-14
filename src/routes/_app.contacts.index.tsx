import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Phone, Smartphone, MapPin, Search, ArrowRight } from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/_app/contacts/")({
  head: () => ({
    meta: [
      { title: "Contacts · Dogar OEP" },
      { name: "description", content: "Directory of client and sponsor contacts with phone numbers and locations." },
    ],
  }),
  component: ContactsPage,
});

type ClientContact = {
  id: string;
  name: string;
  phone: string | null;
  mobile: string | null;
  city: string | null;
  country: string | null;
};

function ContactsPage() {
  const [q, setQ] = useState("");

  const { data: rows = [], isLoading } = useQuery({
    queryKey: ["contacts-directory"],
    queryFn: async () => {
      // The server caps each page at 1000 rows, so page through with offset
      // until a short page signals the end (there are >1000 clients on file).
      const PAGE = 1000;
      const all: ClientContact[] = [];
      for (let offset = 0; ; offset += PAGE) {
        const { data } = await supabase
          .from("clients")
          .select("id, name, phone, mobile, city, country")
          .order("name")
          .range(offset, offset + PAGE - 1);
        const batch = (data ?? []) as ClientContact[];
        all.push(...batch);
        if (batch.length < PAGE) break;
      }
      return all.filter(
        (c: ClientContact) => (c.phone && c.phone.trim()) || (c.mobile && c.mobile.trim()),
      ) as ClientContact[];
    },
  });

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    if (!needle) return rows;
    return rows.filter((r) =>
      [r.name, r.phone, r.mobile, r.city, r.country]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(needle)),
    );
  }, [rows, q]);

  return (
    <>
      <PageHeader
        title="Contacts"
        subtitle="Phone directory for all sponsors and clients on file."
        actions={
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search name, phone, city…"
              className="h-9 w-64 pl-8"
            />
          </div>
        }
      />

      <Card className="p-0">
        <div className="flex items-center justify-between border-b px-4 py-2.5 text-xs text-muted-foreground">
          <span>{isLoading ? "Loading…" : `${filtered.length} contact${filtered.length === 1 ? "" : "s"}`}</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-left text-xs uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-4 py-3">Name</th>
                <th className="px-4 py-3">Phone</th>
                <th className="px-4 py-3">Mobile</th>
                <th className="px-4 py-3">Location</th>
                <th className="px-4 py-3 text-right">Client</th>
              </tr>
            </thead>
            <tbody>
              {isLoading && (
                <tr><td colSpan={5} className="px-4 py-10 text-center text-muted-foreground">Loading contacts…</td></tr>
              )}
              {!isLoading && filtered.length === 0 && (
                <tr><td colSpan={5} className="px-4 py-10 text-center text-muted-foreground">No matching contacts.</td></tr>
              )}
              {filtered.slice(0, 500).map((r) => (
                <tr key={r.id} className="border-t hover:bg-muted/30">
                  <td className="px-4 py-3 font-medium">{r.name}</td>
                  <td className="px-4 py-3">
                    {r.phone ? (
                      <a href={`tel:${r.phone}`} className="inline-flex items-center gap-1.5 text-primary hover:underline">
                        <Phone className="h-3.5 w-3.5" /> {r.phone}
                      </a>
                    ) : <span className="text-muted-foreground">—</span>}
                  </td>
                  <td className="px-4 py-3">
                    {r.mobile ? (
                      <a href={`tel:${r.mobile}`} className="inline-flex items-center gap-1.5 text-primary hover:underline">
                        <Smartphone className="h-3.5 w-3.5" /> {r.mobile}
                      </a>
                    ) : <span className="text-muted-foreground">—</span>}
                  </td>
                  <td className="px-4 py-3 text-muted-foreground">
                    {(r.city || r.country) ? (
                      <span className="inline-flex items-center gap-1.5">
                        <MapPin className="h-3.5 w-3.5" /> {[r.city, r.country].filter(Boolean).join(", ")}
                      </span>
                    ) : "—"}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <Button asChild size="sm" variant="ghost">
                      <Link to="/clients/$id" params={{ id: r.id }}>
                        Open <ArrowRight className="h-3.5 w-3.5" />
                      </Link>
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {filtered.length > 500 && (
          <p className="border-t p-3 text-xs text-muted-foreground">
            Showing first 500 of {filtered.length}. Refine your search to narrow the list.
          </p>
        )}
      </Card>
    </>
  );
}

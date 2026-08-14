import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";

type ContactRow = { id: string; name: string; designation: string | null; phone: string | null; email: string | null; is_primary: number };
type DemandFileRow = { id: string; file_number: string; receiving_date: string | null; sponsor_name: string | null; visa_number: string | null; status: string };
type TransactionRow = { id: string; txn_date: string; txn_type: string; description: string; debit: number | string | null; credit: number | string | null; reference: string | null };
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger,
} from "@/components/ui/dialog";
import { ArrowLeft, ExternalLink, Printer, Plus } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/lib/auth";

export const Route = createFileRoute("/_app/clients/$id")({
  component: ClientDetail,
});

function ClientDetail() {
  const { id } = Route.useParams();
  const { can } = useAuth();
  const canCreateTxn = can("transactions.create");
  const qc = useQueryClient();
  const [txnOpen, setTxnOpen] = useState(false);
  const [txn, setTxn] = useState({
    txn_type: "invoice", txn_date: new Date().toISOString().slice(0, 10),
    description: "", debit: "0", credit: "0", reference: "",
  });

  const { data: client, isLoading } = useQuery({
    queryKey: ["client", id],
    queryFn: async () => {
      const { data, error } = await supabase.from("clients").select("*").eq("id", id).maybeSingle();
      if (error) throw error;
      if (!data) throw notFound();
      return data;
    },
  });

  const { data: contacts = [] } = useQuery({
    queryKey: ["client-contacts", id],
    queryFn: async () => ((await supabase.from("client_contacts").select("*").eq("client_id", id)).data ?? []) as ContactRow[],
  });

  const { data: files = [] } = useQuery({
    queryKey: ["client-files", id],
    queryFn: async () => ((await supabase.from("demand_files").select("*").eq("client_id", id).order("receiving_date", { ascending: false })).data ?? []) as DemandFileRow[],
  });

  const { data: txns = [] } = useQuery({
    queryKey: ["client-txns", id],
    queryFn: async () => ((await supabase.from("transactions").select("*").eq("client_id", id).order("txn_date", { ascending: false })).data ?? []) as TransactionRow[],
  });

  const addTxn = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from("transactions").insert({
        client_id: id,
        txn_type: txn.txn_type,
        txn_date: txn.txn_date,
        description: txn.description,
        debit: Number(txn.debit) || 0,
        credit: Number(txn.credit) || 0,
        reference: txn.reference || null,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Transaction added");
      setTxnOpen(false);
      setTxn({ ...txn, description: "", debit: "0", credit: "0", reference: "" });
      qc.invalidateQueries({ queryKey: ["client-txns", id] });
    },
    onError: (e: any) => toast.error(e.message),
  });

  const totals = txns.reduce(
    (acc: { debit: number; credit: number }, t: TransactionRow) => ({ debit: acc.debit + Number(t.debit), credit: acc.credit + Number(t.credit) }),
    { debit: 0, credit: 0 },
  );
  const closing = totals.debit - totals.credit;

  if (isLoading || !client) {
    return <div className="text-sm text-muted-foreground">Loading…</div>;
  }

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Button asChild variant="ghost" size="sm">
            <Link to="/clients"><ArrowLeft className="h-4 w-4" /></Link>
          </Button>
          <div>
            <h1 className="text-xl font-semibold">{client.name}</h1>
            <p className="text-xs text-muted-foreground">
              Client profile · {client.city || "—"}, {client.country || "—"}
            </p>
          </div>
          <Badge variant={client.status === "active" ? "default" : "secondary"} className="capitalize">
            {client.status}
          </Badge>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={() => window.print()}>
            <Printer className="mr-1 h-4 w-4" /> Print
          </Button>
        </div>
      </div>

      <Tabs defaultValue="profile" className="space-y-6">
        <TabsList className="h-auto w-full justify-start gap-1 overflow-x-auto rounded-xl border bg-card p-1.5">
          <TabsTrigger value="profile">Profile</TabsTrigger>
          <TabsTrigger value="contacts">Contacts</TabsTrigger>
          <TabsTrigger value="files">Demand Files · {files.length}</TabsTrigger>
          <TabsTrigger value="statement">Statement</TabsTrigger>
        </TabsList>

        <TabsContent value="profile" className="mt-0">
          <Card className="p-7">
            <div className="mb-6 border-b pb-4"><h2 className="text-base font-semibold">Client profile</h2><p className="mt-1 text-sm text-muted-foreground">Core office, ownership, and contact information for this client record.</p></div>
            <div className="grid gap-x-8 gap-y-5 sm:grid-cols-2 xl:grid-cols-3">
              <Field label="Name" value={client.name} />
              <Field label="Owner" value={client.owner_name} />
              <Field label="Address" value={client.address} />
              <Field label="City" value={client.city} />
              <Field label="Country" value={client.country} />
              <Field label="Phone" value={client.phone} />
              <Field label="Mobile" value={client.mobile} />
              <Field label="Email" value={client.email} />
              <Field label="OEP License" value={client.oep_license_number} />
              <Field label="Plan / Expiry" value={`${client.plan_name ?? "—"} / ${client.expiry_date ?? "—"}`} />
            </div>
          </Card>
        </TabsContent>

        <TabsContent value="contacts" className="mt-0">
          <Card className="p-7">
            <div className="mb-5 border-b pb-4"><h2 className="text-base font-semibold">Client contacts</h2><p className="mt-1 text-sm text-muted-foreground">Primary and supporting contacts associated with this client.</p></div>
            {contacts.length === 0 ? (
              <p className="text-sm text-muted-foreground">No contacts yet.</p>
            ) : (
              <ul className="divide-y">
                {contacts.map((c) => (
                  <li key={c.id} className="flex items-center justify-between gap-4 py-4">
                    <div>
                      <div className="text-sm font-medium">{c.name}</div>
                      <div className="text-xs text-muted-foreground">{c.designation} · {c.phone} · {c.email}</div>
                    </div>
                    {c.is_primary && <Badge variant="secondary">Primary</Badge>}
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </TabsContent>

        <TabsContent value="files" className="mt-0">
          <Card className="p-0">
            <div className="border-b p-6"><h2 className="text-base font-semibold">Demand files</h2><p className="mt-1 text-sm text-muted-foreground">Select any file to open its full trade capacity, assigned candidates, documents, and direct print controls.</p></div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-muted/50 text-left text-xs uppercase tracking-wide text-muted-foreground">
                  <tr>
                    <th className="px-4 py-3">File No</th>
                    <th className="px-4 py-3">Date</th>
                    <th className="px-4 py-3">Sponsor</th>
                    <th className="px-4 py-3">Visa No</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {files.length === 0 && (
                    <tr><td colSpan={6} className="px-4 py-10 text-center text-muted-foreground">No demand files</td></tr>
                  )}
                  {files.map((f) => <tr key={f.id} className="border-t hover:bg-muted/30"><td className="px-4 py-4 font-medium"><Link to="/demand-files/$id" params={{ id: f.id }} className="text-primary hover:underline">{f.file_number}</Link></td><td className="px-4 py-4 text-muted-foreground">{f.receiving_date ?? "—"}</td><td className="px-4 py-4 text-muted-foreground">{f.sponsor_name ?? "—"}</td><td className="px-4 py-4 text-muted-foreground">{f.visa_number ?? "—"}</td><td className="px-4 py-4"><Badge variant={f.status === "active" ? "default" : "secondary"} className="capitalize">{f.status}</Badge></td><td className="px-4 py-4 text-right"><Button asChild variant="outline" size="sm"><Link to="/demand-files/$id" params={{ id: f.id }}><ExternalLink className="mr-1 h-3.5 w-3.5" /> Open demand</Link></Button></td></tr>)}
                </tbody>
              </table>
            </div>
          </Card>
        </TabsContent>

        <TabsContent value="statement" className="mt-0">
          <Card className="p-0">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b p-4">
              <div className="text-sm">
                <span className="text-muted-foreground">Closing balance: </span>
                <span className="font-semibold">Rs. {closing.toLocaleString()}</span>
              </div>
              <Dialog open={txnOpen} onOpenChange={setTxnOpen}>
                {canCreateTxn && (
                  <DialogTrigger asChild>
                    <Button size="sm"><Plus /> Add transaction</Button>
                  </DialogTrigger>
                )}
                <DialogContent>
                  <DialogHeader><DialogTitle>New transaction</DialogTitle></DialogHeader>
                  <div className="space-y-3 py-2">
                    <div className="grid grid-cols-2 gap-3">
                      <div className="space-y-1.5">
                        <Label>Type</Label>
                        <select
                          className="h-9 w-full rounded-md border bg-background px-3 text-sm"
                          value={txn.txn_type}
                          onChange={(e) => setTxn({ ...txn, txn_type: e.target.value })}
                        >
                          <option value="invoice">Invoice</option>
                          <option value="payment">Payment</option>
                          <option value="credit">Credit Note</option>
                          <option value="debit">Debit Note</option>
                        </select>
                      </div>
                      <div className="space-y-1.5">
                        <Label>Date</Label>
                        <Input type="date" value={txn.txn_date} onChange={(e) => setTxn({ ...txn, txn_date: e.target.value })} />
                      </div>
                    </div>
                    <div className="space-y-1.5">
                      <Label>Description</Label>
                      <Input value={txn.description} onChange={(e) => setTxn({ ...txn, description: e.target.value })} />
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div className="space-y-1.5">
                        <Label>Debit (Rs.)</Label>
                        <Input type="number" value={txn.debit} onChange={(e) => setTxn({ ...txn, debit: e.target.value })} />
                      </div>
                      <div className="space-y-1.5">
                        <Label>Credit (Rs.)</Label>
                        <Input type="number" value={txn.credit} onChange={(e) => setTxn({ ...txn, credit: e.target.value })} />
                      </div>
                    </div>
                    <div className="space-y-1.5">
                      <Label>Reference</Label>
                      <Input value={txn.reference} onChange={(e) => setTxn({ ...txn, reference: e.target.value })} />
                    </div>
                  </div>
                  <DialogFooter>
                    <Button variant="outline" onClick={() => setTxnOpen(false)}>Cancel</Button>
                    <Button onClick={() => addTxn.mutate()} disabled={addTxn.isPending}>Save</Button>
                  </DialogFooter>
                </DialogContent>
              </Dialog>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-muted/50 text-left text-xs uppercase tracking-wide text-muted-foreground">
                  <tr>
                    <th className="px-4 py-3">Date</th>
                    <th className="px-4 py-3">Type</th>
                    <th className="px-4 py-3">Description</th>
                    <th className="px-4 py-3 text-right">Debit</th>
                    <th className="px-4 py-3 text-right">Credit</th>
                  </tr>
                </thead>
                <tbody>
                  {txns.length === 0 && (
                    <tr><td colSpan={5} className="px-4 py-10 text-center text-muted-foreground">No transactions yet</td></tr>
                  )}
                  {txns.map((t) => (
                    <tr key={t.id} className="border-t hover:bg-muted/30">
                      <td className="px-4 py-3 text-muted-foreground">{t.txn_date}</td>
                      <td className="px-4 py-3"><Badge variant="outline" className="uppercase">{t.txn_type}</Badge></td>
                      <td className="px-4 py-3">{t.description}{t.reference ? <div className="text-xs text-muted-foreground">Ref: {t.reference}</div> : null}</td>
                      <td className="px-4 py-3 text-right font-medium">{Number(t.debit) ? `Rs. ${Number(t.debit).toLocaleString()}` : "—"}</td>
                      <td className="px-4 py-3 text-right font-medium">{Number(t.credit) ? `Rs. ${Number(t.credit).toLocaleString()}` : "—"}</td>
                    </tr>
                  ))}
                </tbody>
                {txns.length > 0 && (
                  <tfoot>
                    <tr className="border-t bg-muted/30 font-semibold">
                      <td colSpan={3} className="px-4 py-3 text-right">Totals</td>
                      <td className="px-4 py-3 text-right">Rs. {totals.debit.toLocaleString()}</td>
                      <td className="px-4 py-3 text-right">Rs. {totals.credit.toLocaleString()}</td>
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}

function Field({ label, value }: { label: string; value: string | null | undefined }) {
  return (
    <div>
      <div className="text-xs uppercase tracking-wide text-muted-foreground">{label}</div>
      <div className="mt-0.5 text-sm">{value || "—"}</div>
    </div>
  );
}

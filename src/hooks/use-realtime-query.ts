import { useEffect, useRef } from "react";
import { useQueryClient, type QueryKey } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export function useRealtimeQuery(table: string, queryKeys: QueryKey[]) {
  const queryClient = useQueryClient();
  const queryKeysRef = useRef(queryKeys);
  queryKeysRef.current = queryKeys;

  useEffect(() => {
    const channel = supabase
      .channel(`portal-${table}`)
      .on("postgres_changes", { event: "*", schema: "public", table }, () => {
        for (const queryKey of queryKeysRef.current) {
          queryClient.invalidateQueries({ queryKey });
        }
      })
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [queryClient, table]);
}
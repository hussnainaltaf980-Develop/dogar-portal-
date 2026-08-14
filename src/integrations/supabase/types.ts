export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.5"
  }
  public: {
    Tables: {
      candidates: {
        Row: {
          address: string | null
          cnic: string | null
          created_at: string
          date_of_birth: string | null
          demand_file_id: string | null
          district: string | null
          father_name: string | null
          father_name_arabic: string | null
          gender: string | null
          id: string
          legacy_id: number | null
          marital_status: string | null
          mother_name: string | null
          name: string
          name_arabic: string | null
          nationality: string | null
          next_of_kin_name: string | null
          next_of_kin_nic: string | null
          next_of_kin_phone: string | null
          next_of_kin_relation: string | null
          nicop: string | null
          passport_expiry_date: string | null
          passport_issue_date: string | null
          passport_issue_place: string | null
          passport_no: string | null
          phone: string | null
          photo_url: string | null
          place_of_birth: string | null
          place_of_birth_arabic: string | null
          province: string | null
          qualification: string | null
          religion: string | null
          status: string
          tehsil: string | null
          updated_at: string
          visa_category_id: string | null
        }
        Insert: {
          address?: string | null
          cnic?: string | null
          created_at?: string
          date_of_birth?: string | null
          demand_file_id?: string | null
          district?: string | null
          father_name?: string | null
          father_name_arabic?: string | null
          gender?: string | null
          id?: string
          legacy_id?: number | null
          marital_status?: string | null
          mother_name?: string | null
          name: string
          name_arabic?: string | null
          nationality?: string | null
          next_of_kin_name?: string | null
          next_of_kin_nic?: string | null
          next_of_kin_phone?: string | null
          next_of_kin_relation?: string | null
          nicop?: string | null
          passport_expiry_date?: string | null
          passport_issue_date?: string | null
          passport_issue_place?: string | null
          passport_no?: string | null
          phone?: string | null
          photo_url?: string | null
          place_of_birth?: string | null
          place_of_birth_arabic?: string | null
          province?: string | null
          qualification?: string | null
          religion?: string | null
          status?: string
          tehsil?: string | null
          updated_at?: string
          visa_category_id?: string | null
        }
        Update: {
          address?: string | null
          cnic?: string | null
          created_at?: string
          date_of_birth?: string | null
          demand_file_id?: string | null
          district?: string | null
          father_name?: string | null
          father_name_arabic?: string | null
          gender?: string | null
          id?: string
          legacy_id?: number | null
          marital_status?: string | null
          mother_name?: string | null
          name?: string
          name_arabic?: string | null
          nationality?: string | null
          next_of_kin_name?: string | null
          next_of_kin_nic?: string | null
          next_of_kin_phone?: string | null
          next_of_kin_relation?: string | null
          nicop?: string | null
          passport_expiry_date?: string | null
          passport_issue_date?: string | null
          passport_issue_place?: string | null
          passport_no?: string | null
          phone?: string | null
          photo_url?: string | null
          place_of_birth?: string | null
          place_of_birth_arabic?: string | null
          province?: string | null
          qualification?: string | null
          religion?: string | null
          status?: string
          tehsil?: string | null
          updated_at?: string
          visa_category_id?: string | null
        }
        Relationships: []
      }
      cities: {
        Row: {
          country: string
          created_at: string
          id: string
          legacy_id: number | null
          name: string
          name_arabic: string | null
        }
        Insert: {
          country?: string
          created_at?: string
          id?: string
          legacy_id?: number | null
          name: string
          name_arabic?: string | null
        }
        Update: {
          country?: string
          created_at?: string
          id?: string
          legacy_id?: number | null
          name?: string
          name_arabic?: string | null
        }
        Relationships: []
      }
      client_contacts: {
        Row: {
          client_id: string
          created_at: string
          designation: string | null
          email: string | null
          id: string
          is_primary: boolean
          name: string
          phone: string | null
        }
        Insert: {
          client_id: string
          created_at?: string
          designation?: string | null
          email?: string | null
          id?: string
          is_primary?: boolean
          name: string
          phone?: string | null
        }
        Update: {
          client_id?: string
          created_at?: string
          designation?: string | null
          email?: string | null
          id?: string
          is_primary?: boolean
          name?: string
          phone?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "client_contacts_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      clients: {
        Row: {
          address: string | null
          address_arabic: string | null
          city: string | null
          country: string | null
          created_at: string
          created_by: string | null
          email: string | null
          emigrant_office: string | null
          emigrant_office_city: string | null
          emigrant_office_name: string | null
          expiry_date: string | null
          fax: string | null
          file_prefix: string | null
          id: string
          legacy_id: number | null
          mobile: string | null
          name: string
          name_arabic: string | null
          notes: string | null
          oep_license_number: string | null
          owner_name: string | null
          phone: string | null
          plan_name: string | null
          slug: string | null
          starting_point: string | null
          status: string
          subdomain: string | null
          updated_at: string
        }
        Insert: {
          address?: string | null
          address_arabic?: string | null
          city?: string | null
          country?: string | null
          created_at?: string
          created_by?: string | null
          email?: string | null
          emigrant_office?: string | null
          emigrant_office_city?: string | null
          emigrant_office_name?: string | null
          expiry_date?: string | null
          fax?: string | null
          file_prefix?: string | null
          id?: string
          legacy_id?: number | null
          mobile?: string | null
          name: string
          name_arabic?: string | null
          notes?: string | null
          oep_license_number?: string | null
          owner_name?: string | null
          phone?: string | null
          plan_name?: string | null
          slug?: string | null
          starting_point?: string | null
          status?: string
          subdomain?: string | null
          updated_at?: string
        }
        Update: {
          address?: string | null
          address_arabic?: string | null
          city?: string | null
          country?: string | null
          created_at?: string
          created_by?: string | null
          email?: string | null
          emigrant_office?: string | null
          emigrant_office_city?: string | null
          emigrant_office_name?: string | null
          expiry_date?: string | null
          fax?: string | null
          file_prefix?: string | null
          id?: string
          legacy_id?: number | null
          mobile?: string | null
          name?: string
          name_arabic?: string | null
          notes?: string | null
          oep_license_number?: string | null
          owner_name?: string | null
          phone?: string | null
          plan_name?: string | null
          slug?: string | null
          starting_point?: string | null
          status?: string
          subdomain?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      demand_files: {
        Row: {
          client_id: string
          country: string | null
          created_at: string
          created_by: string | null
          file_number: string
          id: string
          legacy_id: number | null
          notes: string | null
          permission_no: string | null
          receiving_date: string | null
          sponsor_address: string | null
          sponsor_name: string | null
          sponsor_phone: string | null
          status: string
          total_amount: number | null
          total_visas: number | null
          updated_at: string
          visa_category_id: string | null
          visa_number: string | null
        }
        Insert: {
          client_id: string
          country?: string | null
          created_at?: string
          created_by?: string | null
          file_number: string
          id?: string
          legacy_id?: number | null
          notes?: string | null
          permission_no?: string | null
          receiving_date?: string | null
          sponsor_address?: string | null
          sponsor_name?: string | null
          sponsor_phone?: string | null
          status?: string
          total_amount?: number | null
          total_visas?: number | null
          updated_at?: string
          visa_category_id?: string | null
          visa_number?: string | null
        }
        Update: {
          client_id?: string
          country?: string | null
          created_at?: string
          created_by?: string | null
          file_number?: string
          id?: string
          legacy_id?: number | null
          notes?: string | null
          permission_no?: string | null
          receiving_date?: string | null
          sponsor_address?: string | null
          sponsor_name?: string | null
          sponsor_phone?: string | null
          status?: string
          total_amount?: number | null
          total_visas?: number | null
          updated_at?: string
          visa_category_id?: string | null
          visa_number?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "demand_files_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      demand_trades: {
        Row: {
          created_at: string
          demand_file_id: string
          id: string
          quantity: number
          salary: number
          visa_category_id: string | null
          visa_category_name: string
        }
        Insert: {
          created_at?: string
          demand_file_id: string
          id?: string
          quantity?: number
          salary?: number
          visa_category_id?: string | null
          visa_category_name: string
        }
        Update: {
          created_at?: string
          demand_file_id?: string
          id?: string
          quantity?: number
          salary?: number
          visa_category_id?: string | null
          visa_category_name?: string
        }
        Relationships: [
          {
            foreignKeyName: "demand_trades_demand_file_id_fkey"
            columns: ["demand_file_id"]
            isOneToOne: false
            referencedRelation: "demand_files"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "demand_trades_visa_category_id_fkey"
            columns: ["visa_category_id"]
            isOneToOne: false
            referencedRelation: "visa_categories"
            referencedColumns: ["id"]
          },
        ]
      }
      embassies: {
        Row: {
          address: string | null
          city: string | null
          country: string
          created_at: string
          email: string | null
          id: string
          legacy_id: number | null
          name: string
          phone: string | null
        }
        Insert: {
          address?: string | null
          city?: string | null
          country: string
          created_at?: string
          email?: string | null
          id?: string
          legacy_id?: number | null
          name: string
          phone?: string | null
        }
        Update: {
          address?: string | null
          city?: string | null
          country?: string
          created_at?: string
          email?: string | null
          id?: string
          legacy_id?: number | null
          name?: string
          phone?: string | null
        }
        Relationships: []
      }
      medical_centers: {
        Row: {
          address: string | null
          city: string | null
          code: string | null
          created_at: string
          id: string
          legacy_id: number | null
          name: string
          phone: string | null
        }
        Insert: {
          address?: string | null
          city?: string | null
          code?: string | null
          created_at?: string
          id?: string
          legacy_id?: number | null
          name: string
          phone?: string | null
        }
        Update: {
          address?: string | null
          city?: string | null
          code?: string | null
          created_at?: string
          id?: string
          legacy_id?: number | null
          name?: string
          phone?: string | null
        }
        Relationships: []
      }
      profiles: {
        Row: {
          avatar_url: string | null
          created_at: string
          email: string | null
          full_name: string
          id: string
        }
        Insert: {
          avatar_url?: string | null
          created_at?: string
          email?: string | null
          full_name?: string
          id: string
        }
        Update: {
          avatar_url?: string | null
          created_at?: string
          email?: string | null
          full_name?: string
          id?: string
        }
        Relationships: []
      }
      trade_assignments: {
        Row: {
          candidate_id: string
          created_at: string
          id: string
          status: string
          trade_id: string
        }
        Insert: {
          candidate_id: string
          created_at?: string
          id?: string
          status?: string
          trade_id: string
        }
        Update: {
          candidate_id?: string
          created_at?: string
          id?: string
          status?: string
          trade_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "trade_assignments_candidate_id_fkey"
            columns: ["candidate_id"]
            isOneToOne: false
            referencedRelation: "candidates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "trade_assignments_trade_id_fkey"
            columns: ["trade_id"]
            isOneToOne: false
            referencedRelation: "demand_trades"
            referencedColumns: ["id"]
          },
        ]
      }
      transactions: {
        Row: {
          client_id: string
          created_at: string
          created_by: string | null
          credit: number
          debit: number
          demand_file_id: string | null
          description: string
          id: string
          legacy_id: number | null
          method: string | null
          reference: string | null
          txn_date: string
          txn_type: string
        }
        Insert: {
          client_id: string
          created_at?: string
          created_by?: string | null
          credit?: number
          debit?: number
          demand_file_id?: string | null
          description?: string
          id?: string
          legacy_id?: number | null
          method?: string | null
          reference?: string | null
          txn_date?: string
          txn_type?: string
        }
        Update: {
          client_id?: string
          created_at?: string
          created_by?: string | null
          credit?: number
          debit?: number
          demand_file_id?: string | null
          description?: string
          id?: string
          legacy_id?: number | null
          method?: string | null
          reference?: string | null
          txn_date?: string
          txn_type?: string
        }
        Relationships: [
          {
            foreignKeyName: "transactions_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transactions_demand_file_id_fkey"
            columns: ["demand_file_id"]
            isOneToOne: false
            referencedRelation: "demand_files"
            referencedColumns: ["id"]
          },
        ]
      }
      user_roles: {
        Row: {
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Insert: {
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
      visa_categories: {
        Row: {
          created_at: string
          description: string | null
          id: string
          legacy_id: number | null
          name: string
          name_arabic: string | null
        }
        Insert: {
          created_at?: string
          description?: string | null
          id?: string
          legacy_id?: number | null
          name: string
          name_arabic?: string | null
        }
        Update: {
          created_at?: string
          description?: string | null
          id?: string
          legacy_id?: number | null
          name?: string
          name_arabic?: string | null
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
    }
    Enums: {
      app_role: "admin" | "manager" | "staff"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      app_role: ["admin", "manager", "staff"],
    },
  },
} as const

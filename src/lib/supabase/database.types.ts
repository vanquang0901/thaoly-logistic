/**
 * Kiểu dữ liệu của database Supabase.
 *
 * File này là bản giữ chỗ (chưa có bảng nào). Sau khi tạo bảng trên Supabase, sinh lại bằng:
 *
 *   SUPABASE_PROJECT_ID=<project-ref> npm run db:types
 */
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  public: {
    Tables: {
      [_ in never]: never;
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      [_ in never]: never;
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

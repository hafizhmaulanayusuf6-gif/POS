/**
 * PROVISIONAL TypeScript database definitions for ZieMarket (Phase 2).
 *
 * Local Supabase CLI / Docker was unavailable during Phase 2 execution, so this file
 * is hand-aligned to supabase/migrations/20261204000100..20261204001000.
 *
 * Regenerate from the actual migrated PostgreSQL schema once local Supabase is running:
 *   supabase gen types typescript --local > src/types/database.types.ts
 */

export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type DatabaseRole = 'admin' | 'kasir';
export type MemberStatus = 'aktif' | 'nonaktif';
export type InventoryMovementType = 'sale' | 'restock' | 'adjustment';

export interface Database {
  public: {
    Tables: {
      profiles: {
        Row: {
          id: string;
          name: string;
          email: string;
          role: DatabaseRole;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id: string;
          name: string;
          email: string;
          role?: DatabaseRole;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          name?: string;
          email?: string;
          role?: DatabaseRole;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      categories: {
        Row: {
          id: number;
          name: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: never;
          name: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: never;
          name?: string;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      products: {
        Row: {
          id: number;
          name: string;
          description: string;
          category_id: number;
          price: number;
          stock: number;
          image_path: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: never;
          name: string;
          description: string;
          category_id: number;
          price: number;
          stock?: number;
          image_path?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: never;
          name?: string;
          description?: string;
          category_id?: number;
          price?: number;
          stock?: number;
          image_path?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'products_category_id_fkey';
            columns: ['category_id'];
            isOneToOne: false;
            referencedRelation: 'categories';
            referencedColumns: ['id'];
          },
        ];
      };
      members: {
        Row: {
          id: number;
          name: string;
          address: string;
          phone: string;
          email: string;
          status: MemberStatus;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: never;
          name: string;
          address: string;
          phone: string;
          email: string;
          status?: MemberStatus;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: never;
          name?: string;
          address?: string;
          phone?: string;
          email?: string;
          status?: MemberStatus;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      orders: {
        Row: {
          id: number;
          invoice_number: string;
          member_id: number | null;
          cashier_id: string;
          total: number;
          paid_amount: number;
          idempotency_key: string;
          request_fingerprint: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: never;
          invoice_number: string;
          member_id?: number | null;
          cashier_id: string;
          total: number;
          paid_amount: number;
          idempotency_key: string;
          request_fingerprint: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: never;
          invoice_number?: string;
          member_id?: number | null;
          cashier_id?: string;
          total?: number;
          paid_amount?: number;
          idempotency_key?: string;
          request_fingerprint?: string;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'orders_member_id_fkey';
            columns: ['member_id'];
            isOneToOne: false;
            referencedRelation: 'members';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'orders_cashier_id_fkey';
            columns: ['cashier_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      order_items: {
        Row: {
          id: number;
          order_id: number;
          product_id: number;
          product_name: string;
          price: number;
          quantity: number;
          subtotal: number;
          created_at: string;
        };
        Insert: {
          id?: never;
          order_id: number;
          product_id: number;
          product_name: string;
          price: number;
          quantity: number;
          subtotal: number;
          created_at?: string;
        };
        Update: {
          id?: never;
          order_id?: number;
          product_id?: number;
          product_name?: string;
          price?: number;
          quantity?: number;
          subtotal?: number;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'order_items_order_id_fkey';
            columns: ['order_id'];
            isOneToOne: false;
            referencedRelation: 'orders';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'order_items_product_id_fkey';
            columns: ['product_id'];
            isOneToOne: false;
            referencedRelation: 'products';
            referencedColumns: ['id'];
          },
        ];
      };
      inventory_movements: {
        Row: {
          id: number;
          product_id: number;
          quantity_change: number;
          movement_type: InventoryMovementType;
          reason: string | null;
          related_order_id: number | null;
          user_id: string;
          created_at: string;
        };
        Insert: {
          id?: never;
          product_id: number;
          quantity_change: number;
          movement_type: InventoryMovementType;
          reason?: string | null;
          related_order_id?: number | null;
          user_id: string;
          created_at?: string;
        };
        Update: {
          id?: never;
          product_id?: number;
          quantity_change?: number;
          movement_type?: InventoryMovementType;
          reason?: string | null;
          related_order_id?: number | null;
          user_id?: string;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'inventory_movements_product_id_fkey';
            columns: ['product_id'];
            isOneToOne: false;
            referencedRelation: 'products';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'inventory_movements_related_order_id_fkey';
            columns: ['related_order_id'];
            isOneToOne: false;
            referencedRelation: 'orders';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'inventory_movements_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
    };
    Views: Record<string, never>;
    Functions: {
      current_user_role: {
        Args: Record<PropertyKey, never>;
        Returns: DatabaseRole | null;
      };
      is_admin: {
        Args: Record<PropertyKey, never>;
        Returns: boolean;
      };
      is_staff: {
        Args: Record<PropertyKey, never>;
        Returns: boolean;
      };
      create_sale: {
        Args: {
          p_items: Json;
          p_member_id?: number | null;
          p_paid_amount: number;
          p_idempotency_key: string;
        };
        Returns: Json;
      };
      adjust_product_stock: {
        Args: {
          p_product_id: number;
          p_quantity_change: number;
          p_movement_type: 'restock' | 'adjustment';
          p_reason?: string | null;
        };
        Returns: Json;
      };
    };
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
}

export interface CreateSaleItemInput {
  product_id: number;
  quantity: number;
}

export interface CreateSaleResultItem {
  id: number;
  product_id: number;
  product_name: string;
  price: number;
  quantity: number;
  subtotal: number;
}

export interface CreateSaleResult {
  success: true;
  idempotent_replay: boolean;
  order_id: number;
  invoice_number: string;
  cashier_id: string;
  cashier_name: string;
  member: { id: number; name: string } | null;
  total: number;
  paid_amount: number;
  change_amount: number;
  created_at: string;
  items: CreateSaleResultItem[];
}

export interface AdjustStockResult {
  success: true;
  product_id: number;
  previous_stock: number;
  quantity_change: number;
  new_stock: number;
  movement_type: 'restock' | 'adjustment';
}

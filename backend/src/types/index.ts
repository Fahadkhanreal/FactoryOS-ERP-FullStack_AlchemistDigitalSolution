import { Request } from 'express';

export type UserRole =
  | 'worker'
  | 'supervisor'
  | 'qc_inspector'
  | 'inventory_manager'
  | 'dept_head'
  | 'plant_manager'
  | 'ceo';

export interface AuthenticatedUser {
  id: string;
  full_name: string;
  email: string;
  role: UserRole;
  department_id: string | null;
  line_name: string | null;
  shift: string;
  is_active: boolean;
}

export interface AuthedRequest extends Request {
  user?: AuthenticatedUser;
}

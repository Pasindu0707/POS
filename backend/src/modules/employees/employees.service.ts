import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, Shift } from '@prisma/client';
import { TENANT_PRISMA, TenantPrismaClient } from '../../prisma/tenant-prisma.provider';
import { TenantContextService } from '../../common/tenant-context/tenant-context.service';
import { AuthService } from '../auth/auth.service';
import { PlanLimitsService } from '../tenants/plan-limits.service';
import { CreateEmployeeDto, UpdateEmployeeDto } from './dto/employee.dto';

const EMPLOYEE_SELECT = {
  id: true,
  email: true,
  fullName: true,
  role: true,
  isActive: true,
  createdAt: true,
  locationId: true,
  location: { select: { id: true, name: true, type: true } },
} satisfies Prisma.UserSelect;

@Injectable()
export class EmployeesService {
  constructor(
    @Inject(TENANT_PRISMA) private readonly db: TenantPrismaClient,
    private readonly planLimits: PlanLimitsService,
    private readonly tenantContext: TenantContextService,
  ) {}

  // ---------- Staff accounts ----------

  async createEmployee(dto: CreateEmployeeDto) {
    await this.planLimits.assertCanAddUser();
    const existing = await this.db.user.findFirst({ where: { email: dto.email.toLowerCase() } });
    if (existing) throw new ConflictException('An account with this email already exists');

    return this.db.user.create({
      data: {
        email: dto.email.toLowerCase(),
        fullName: dto.fullName,
        passwordHash: await AuthService.hashPassword(dto.password),
        role: dto.role,
        locationId: dto.locationId ?? null,
      } as Prisma.UserUncheckedCreateInput,
      select: EMPLOYEE_SELECT,
    });
  }

  listEmployees() {
    return this.db.user.findMany({ select: EMPLOYEE_SELECT, orderBy: { fullName: 'asc' } });
  }

  async updateEmployee(id: string, dto: UpdateEmployeeDto) {
    const before = await this.db.user.findUnique({ where: { id }, select: EMPLOYEE_SELECT });
    if (!before) throw new NotFoundException('Employee not found');

    const after = await this.db.user.update({
      where: { id },
      data: dto,
      select: EMPLOYEE_SELECT,
    });
    this.tenantContext.setAuditSnapshot({ entityId: id, before, after });
    return after;
  }

  /** A manager/owner moves THEIR OWN operating branch (so they can sell from another location). */
  async switchMyBranch(userId: string, locationId: string) {
    const location = await this.db.location.findFirst({ where: { id: locationId } });
    if (!location) throw new NotFoundException('Location not found');
    await this.db.user.update({ where: { id: userId }, data: { locationId } });
    return { id: location.id, name: location.name, type: location.type };
  }

  // ---------- Shift tracking ----------

  async clockIn(employeeId: string): Promise<Shift> {
    const open = await this.openShift(employeeId);
    if (open) {
      throw new BadRequestException('Already clocked in — clock out of the open shift first');
    }
    return this.db.shift.create({
      data: { employeeId, clockIn: new Date() } as Prisma.ShiftUncheckedCreateInput,
    });
  }

  async clockOut(employeeId: string): Promise<Shift & { durationMinutes: number }> {
    const open = await this.openShift(employeeId);
    if (!open) {
      throw new BadRequestException('No open shift to clock out of');
    }
    const clockOut = new Date();
    const shift = await this.db.shift.update({
      where: { id: open.id },
      data: { clockOut },
    });
    return {
      ...shift,
      durationMinutes: Math.round((clockOut.getTime() - shift.clockIn.getTime()) / 60_000),
    };
  }

  /** The authenticated employee's currently-open shift, or null if clocked out. */
  currentShift(employeeId: string): Promise<Shift | null> {
    return this.openShift(employeeId);
  }

  listShifts(employeeId?: string) {
    return this.db.shift.findMany({
      where: employeeId ? { employeeId } : {},
      include: { employee: { select: { id: true, fullName: true, email: true, role: true } } },
      orderBy: { clockIn: 'desc' },
      take: 200,
    });
  }

  private openShift(employeeId: string): Promise<Shift | null> {
    return this.db.shift.findFirst({ where: { employeeId, clockOut: null } });
  }
}

import { BadRequestException, Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { Roles } from '../../common/decorators/roles.decorator';
import { ReportingService } from './reporting.service';

function parseDate(value: string | undefined, fallback: Date): Date {
  if (!value) return fallback;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    throw new BadRequestException(`Invalid date: ${value}`);
  }
  return date;
}

@ApiTags('reporting')
@ApiBearerAuth()
@Roles(Role.OWNER, Role.MANAGER)
@Controller('reporting')
export class ReportingController {
  constructor(private readonly reportingService: ReportingService) {}

  @Get('daily-sales')
  @ApiOperation({ summary: 'Daily sales performance metrics' })
  @ApiQuery({ name: 'date', required: false, example: '2026-06-12' })
  dailySales(@Query('date') date?: string) {
    return this.reportingService.dailySales(parseDate(date, new Date()));
  }

  @Get('shift-summaries')
  @ApiOperation({ summary: 'Revenue summaries per shift' })
  @ApiQuery({ name: 'from', required: false })
  @ApiQuery({ name: 'to', required: false })
  shiftSummaries(@Query('from') from?: string, @Query('to') to?: string) {
    const toDate = parseDate(to, new Date());
    const fromDate = parseDate(from, new Date(toDate.getTime() - 7 * 86_400_000));
    return this.reportingService.shiftSummaries(fromDate, toDate);
  }

  @Get('tax-liabilities')
  @ApiOperation({ summary: 'Tax collected per day over a range' })
  @ApiQuery({ name: 'from', required: false })
  @ApiQuery({ name: 'to', required: false })
  taxLiabilities(@Query('from') from?: string, @Query('to') to?: string) {
    const toDate = parseDate(to, new Date());
    const fromDate = parseDate(from, new Date(toDate.getTime() - 30 * 86_400_000));
    return this.reportingService.taxLiabilities(fromDate, toDate);
  }

  @Get('top-skus')
  @ApiOperation({ summary: 'Top-moving SKUs by units sold' })
  @ApiQuery({ name: 'from', required: false })
  @ApiQuery({ name: 'to', required: false })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  topSkus(
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('limit') limit?: string,
  ) {
    const toDate = parseDate(to, new Date());
    const fromDate = parseDate(from, new Date(toDate.getTime() - 30 * 86_400_000));
    return this.reportingService.topSkus(fromDate, toDate, limit ? Number(limit) : 10);
  }

  @Get('sales-by-branch')
  @ApiOperation({ summary: 'Revenue, ticket count and average ticket per branch' })
  @ApiQuery({ name: 'from', required: false })
  @ApiQuery({ name: 'to', required: false })
  salesByBranch(@Query('from') from?: string, @Query('to') to?: string) {
    const toDate = parseDate(to, new Date());
    const fromDate = parseDate(from, new Date(toDate.getTime() - 30 * 86_400_000));
    return this.reportingService.salesByBranch(fromDate, toDate);
  }

  @Get('payment-methods')
  @ApiOperation({ summary: 'Settled totals split by payment method' })
  @ApiQuery({ name: 'from', required: false })
  @ApiQuery({ name: 'to', required: false })
  paymentMethods(@Query('from') from?: string, @Query('to') to?: string) {
    const toDate = parseDate(to, new Date());
    const fromDate = parseDate(from, new Date(toDate.getTime() - 30 * 86_400_000));
    return this.reportingService.paymentMethodBreakdown(fromDate, toDate);
  }

  @Get('stock-by-location')
  @ApiOperation({ summary: 'Units, low-stock count and retail value held per location' })
  stockByLocation() {
    return this.reportingService.stockByLocation();
  }
}

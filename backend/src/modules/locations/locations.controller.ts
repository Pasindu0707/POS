import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { Roles } from '../../common/decorators/roles.decorator';
import { RequiresFeature } from '../../common/decorators/requires-feature.decorator';
import { CreateLocationDto, UpdateLocationDto } from './dto/location.dto';
import { AddStockDto, CreateTransferDto } from './dto/stock.dto';
import { LocationsService } from './locations.service';

@ApiTags('locations & stock')
@ApiBearerAuth()
@Roles(Role.OWNER, Role.MANAGER)
@Controller('locations')
export class LocationsController {
  constructor(private readonly locationsService: LocationsService) {}

  // ---- Locations ----

  @Get()
  @ApiOperation({ summary: 'List branches & warehouses' })
  list() {
    return this.locationsService.listLocations();
  }

  @Post()
  @ApiOperation({ summary: 'Create a branch or warehouse' })
  create(@Body() dto: CreateLocationDto) {
    return this.locationsService.createLocation(dto);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Rename / change a location' })
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateLocationDto) {
    return this.locationsService.updateLocation(id, dto);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Delete an empty location' })
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.locationsService.deleteLocation(id);
  }

  // ---- Per-location stock ----

  @Get(':id/stock')
  @ApiOperation({ summary: 'Products with their quantity at this location' })
  stock(@Param('id', ParseUUIDPipe) id: string) {
    return this.locationsService.getLocationStock(id);
  }

  @Post(':id/stock')
  @ApiOperation({ summary: 'Receive / adjust stock at this location' })
  addStock(@Param('id', ParseUUIDPipe) id: string, @Body() dto: AddStockDto) {
    return this.locationsService.addStock(id, dto);
  }

  // ---- Transfers (multi-branch feature; single-location plans never transfer) ----

  @Get('transfers/history')
  @RequiresFeature('multi-branch')
  @ApiOperation({ summary: 'Recent stock transfers' })
  transfers(@Query('take') take?: string) {
    return this.locationsService.listTransfers(take ? Number(take) : 100);
  }

  @Post('transfers')
  @RequiresFeature('multi-branch')
  @ApiOperation({ summary: 'Move stock between two locations (atomic)' })
  createTransfer(@Body() dto: CreateTransferDto) {
    return this.locationsService.createTransfer(dto);
  }
}

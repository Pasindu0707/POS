import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseBoolPipe,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { Audited } from '../../common/decorators/audited.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { CreateCategoryDto } from './dto/category.dto';
import { CreateProductDto, UpdateProductDto } from './dto/product.dto';
import { StockAdjustmentDto } from './dto/stock-adjustment.dto';
import { InventoryService } from './inventory.service';

@ApiTags('inventory')
@ApiBearerAuth()
@Controller('inventory')
export class InventoryController {
  constructor(private readonly inventoryService: InventoryService) {}

  // ---- Categories ----

  @Post('categories')
  @Roles(Role.OWNER, Role.MANAGER)
  @ApiOperation({ summary: 'Create category' })
  createCategory(@Body() dto: CreateCategoryDto) {
    return this.inventoryService.createCategory(dto);
  }

  @Get('categories')
  @ApiOperation({ summary: 'List categories' })
  listCategories() {
    return this.inventoryService.listCategories();
  }

  @Delete('categories/:id')
  @Roles(Role.OWNER, Role.MANAGER)
  @Audited('CATEGORY_DELETE', 'Category')
  @ApiOperation({ summary: 'Delete category' })
  deleteCategory(@Param('id', ParseUUIDPipe) id: string) {
    return this.inventoryService.deleteCategory(id);
  }

  // ---- Products ----

  @Post('products')
  @Roles(Role.OWNER, Role.MANAGER)
  @ApiOperation({ summary: 'Create product (enforces plan max_products quota)' })
  createProduct(@Body() dto: CreateProductDto) {
    return this.inventoryService.createProduct(dto);
  }

  @Get('products')
  @ApiOperation({ summary: 'List products of the current tenant' })
  @ApiQuery({ name: 'includeInactive', required: false, type: Boolean })
  listProducts(
    @Query('includeInactive', new ParseBoolPipe({ optional: true })) includeInactive?: boolean,
  ) {
    return this.inventoryService.listProducts(includeInactive ?? false);
  }

  @Get('products/:id')
  @ApiOperation({ summary: 'Get a single product' })
  getProduct(@Param('id', ParseUUIDPipe) id: string) {
    return this.inventoryService.getProduct(id);
  }

  @Patch('products/:id')
  @Roles(Role.OWNER, Role.MANAGER)
  @Audited('PRODUCT_UPDATE', 'Product')
  @ApiOperation({ summary: 'Update product (price changes are audit-logged)' })
  updateProduct(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateProductDto) {
    return this.inventoryService.updateProduct(id, dto);
  }

  @Delete('products/:id')
  @Roles(Role.OWNER, Role.MANAGER)
  @Audited('PRODUCT_DEACTIVATE', 'Product')
  @ApiOperation({ summary: 'Soft-delete (deactivate) a product' })
  deactivateProduct(@Param('id', ParseUUIDPipe) id: string) {
    return this.inventoryService.deactivateProduct(id);
  }

  // ---- Stock ----

  @Post('products/:id/adjust-stock')
  @Roles(Role.OWNER, Role.MANAGER)
  @Audited('STOCK_ADJUSTMENT', 'Product')
  @ApiOperation({ summary: 'Manual restock/adjustment with inventory log entry' })
  adjustStock(@Param('id', ParseUUIDPipe) id: string, @Body() dto: StockAdjustmentDto) {
    return this.inventoryService.adjustStock(id, dto);
  }

  @Get('logs')
  @Roles(Role.OWNER, Role.MANAGER)
  @ApiOperation({ summary: 'Inventory movement history (latest 200)' })
  @ApiQuery({ name: 'productId', required: false })
  listLogs(@Query('productId') productId?: string) {
    return this.inventoryService.listInventoryLogs(productId);
  }
}

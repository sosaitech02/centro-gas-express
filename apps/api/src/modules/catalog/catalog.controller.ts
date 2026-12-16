import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { UserRole } from '@prisma/client';
import { PERMISSIONS } from '../../common/constants/permissions';
import { CurrentEstablishmentId } from '../../common/decorators/current-establishment.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import type {
  AuthenticatedRequest,
  AuthenticatedUser,
} from '../../common/types/auth.types';
import { CatalogService, type CatalogRequestMeta } from './catalog.service';
import {
  CreateBrandDto,
  ListBrandsQueryDto,
  UpdateBrandDto,
} from './dto/brand.dto';
import {
  CreateCategoryDto,
  ListCategoriesQueryDto,
  UpdateCategoryDto,
} from './dto/category.dto';
import { ListPricesQueryDto, VersionPriceDto } from './dto/price.dto';
import {
  CreateProductDto,
  ListProductsQueryDto,
  UpdateProductDto,
} from './dto/product.dto';
import { CreateSizeDto, ListSizesQueryDto, UpdateSizeDto } from './dto/size.dto';

@Controller('catalog')
export class CatalogController {
  constructor(private readonly catalogService: CatalogService) {}

  // ==========================================================================
  // Categorías
  // ==========================================================================
  @Get('categories')
  @Roles(UserRole.GENERAL_ADMIN, UserRole.ACCOUNTING)
  @RequirePermissions(PERMISSIONS.CATALOG_READ)
  async listCategories(
    @CurrentEstablishmentId() establishmentId: string,
    @Query() query: ListCategoriesQueryDto,
    @Req() req: AuthenticatedRequest,
  ) {
    const result = await this.catalogService.listCategories(establishmentId, query);
    return { ...result, requestId: req.requestId };
  }

  @Post('categories')
  @Roles(UserRole.GENERAL_ADMIN)
  @RequirePermissions(PERMISSIONS.CATALOG_MANAGE)
  @Throttle({ default: { ttl: 60_000, limit: 60 } })
  async createCategory(
    @CurrentUser() actor: AuthenticatedUser,
    @CurrentEstablishmentId() establishmentId: string,
    @Body() dto: CreateCategoryDto,
    @Req() req: AuthenticatedRequest,
  ) {
    const result = await this.catalogService.createCategory(
      actor,
      establishmentId,
      dto,
      this.toMeta(req),
    );
    return { ...result, requestId: req.requestId };
  }

  @Patch('categories/:id')
  @Roles(UserRole.GENERAL_ADMIN)
  @RequirePermissions(PERMISSIONS.CATALOG_MANAGE)
  async updateCategory(
    @CurrentUser() actor: AuthenticatedUser,
    @CurrentEstablishmentId() establishmentId: string,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateCategoryDto,
    @Req() req: AuthenticatedRequest,
  ) {
    const result = await this.catalogService.updateCategory(
      actor,
      establishmentId,
      id,
      dto,
      this.toMeta(req),
    );
    return { ...result, requestId: req.requestId };
  }

  // ==========================================================================
  // Marcas
  // ==========================================================================
  @Get('brands')
  @Roles(UserRole.GENERAL_ADMIN, UserRole.ACCOUNTING)
  @RequirePermissions(PERMISSIONS.CATALOG_READ)
  async listBrands(
    @CurrentEstablishmentId() establishmentId: string,
    @Query() query: ListBrandsQueryDto,
    @Req() req: AuthenticatedRequest,
  ) {
    const result = await this.catalogService.listBrands(establishmentId, query);
    return { ...result, requestId: req.requestId };
  }

  @Post('brands')
  @Roles(UserRole.GENERAL_ADMIN)
  @RequirePermissions(PERMISSIONS.CATALOG_MANAGE)
  @Throttle({ default: { ttl: 60_000, limit: 60 } })
  async createBrand(
    @CurrentUser() actor: AuthenticatedUser,
    @CurrentEstablishmentId() establishmentId: string,
    @Body() dto: CreateBrandDto,
    @Req() req: AuthenticatedRequest,
  ) {
    const result = await this.catalogService.createBrand(
      actor,
      establishmentId,
      dto,
      this.toMeta(req),
    );
    return { ...result, requestId: req.requestId };
  }

  @Patch('brands/:id')
  @Roles(UserRole.GENERAL_ADMIN)
  @RequirePermissions(PERMISSIONS.CATALOG_MANAGE)
  async updateBrand(
    @CurrentUser() actor: AuthenticatedUser,
    @CurrentEstablishmentId() establishmentId: string,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateBrandDto,
    @Req() req: AuthenticatedRequest,
  ) {
    const result = await this.catalogService.updateBrand(
      actor,
      establishmentId,
      id,
      dto,
      this.toMeta(req),
    );
    return { ...result, requestId: req.requestId };
  }

  // ==========================================================================
  // Tamaños
  // ==========================================================================
  @Get('sizes')
  @Roles(UserRole.GENERAL_ADMIN, UserRole.ACCOUNTING)
  @RequirePermissions(PERMISSIONS.CATALOG_READ)
  async listSizes(
    @CurrentEstablishmentId() establishmentId: string,
    @Query() query: ListSizesQueryDto,
    @Req() req: AuthenticatedRequest,
  ) {
    const result = await this.catalogService.listSizes(establishmentId, query);
    return { ...result, requestId: req.requestId };
  }

  @Post('sizes')
  @Roles(UserRole.GENERAL_ADMIN)
  @RequirePermissions(PERMISSIONS.CATALOG_MANAGE)
  @Throttle({ default: { ttl: 60_000, limit: 60 } })
  async createSize(
    @CurrentUser() actor: AuthenticatedUser,
    @CurrentEstablishmentId() establishmentId: string,
    @Body() dto: CreateSizeDto,
    @Req() req: AuthenticatedRequest,
  ) {
    const result = await this.catalogService.createSize(
      actor,
      establishmentId,
      dto,
      this.toMeta(req),
    );
    return { ...result, requestId: req.requestId };
  }

  @Patch('sizes/:id')
  @Roles(UserRole.GENERAL_ADMIN)
  @RequirePermissions(PERMISSIONS.CATALOG_MANAGE)
  async updateSize(
    @CurrentUser() actor: AuthenticatedUser,
    @CurrentEstablishmentId() establishmentId: string,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateSizeDto,
    @Req() req: AuthenticatedRequest,
  ) {
    const result = await this.catalogService.updateSize(
      actor,
      establishmentId,
      id,
      dto,
      this.toMeta(req),
    );
    return { ...result, requestId: req.requestId };
  }

  // ==========================================================================
  // Productos
  // ==========================================================================
  @Get('products')
  @Roles(UserRole.GENERAL_ADMIN, UserRole.ACCOUNTING)
  @RequirePermissions(PERMISSIONS.CATALOG_READ)
  async listProducts(
    @CurrentEstablishmentId() establishmentId: string,
    @Query() query: ListProductsQueryDto,
    @Req() req: AuthenticatedRequest,
  ) {
    const result = await this.catalogService.listProducts(establishmentId, query);
    return { ...result, requestId: req.requestId };
  }

  @Post('products')
  @Roles(UserRole.GENERAL_ADMIN)
  @RequirePermissions(PERMISSIONS.CATALOG_MANAGE)
  @Throttle({ default: { ttl: 60_000, limit: 60 } })
  async createProduct(
    @CurrentUser() actor: AuthenticatedUser,
    @CurrentEstablishmentId() establishmentId: string,
    @Body() dto: CreateProductDto,
    @Req() req: AuthenticatedRequest,
  ) {
    const result = await this.catalogService.createProduct(
      actor,
      establishmentId,
      dto,
      this.toMeta(req),
    );
    return { ...result, requestId: req.requestId };
  }

  @Patch('products/:id')
  @Roles(UserRole.GENERAL_ADMIN)
  @RequirePermissions(PERMISSIONS.CATALOG_MANAGE)
  async updateProduct(
    @CurrentUser() actor: AuthenticatedUser,
    @CurrentEstablishmentId() establishmentId: string,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateProductDto,
    @Req() req: AuthenticatedRequest,
  ) {
    const result = await this.catalogService.updateProduct(
      actor,
      establishmentId,
      id,
      dto,
      this.toMeta(req),
    );
    return { ...result, requestId: req.requestId };
  }

  @Patch('products/:id/deactivate')
  @Roles(UserRole.GENERAL_ADMIN)
  @RequirePermissions(PERMISSIONS.CATALOG_DEACTIVATE)
  async deactivateProduct(
    @CurrentUser() actor: AuthenticatedUser,
    @CurrentEstablishmentId() establishmentId: string,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Req() req: AuthenticatedRequest,
  ) {
    const result = await this.catalogService.deactivateProduct(
      actor,
      establishmentId,
      id,
      this.toMeta(req),
    );
    return { ...result, requestId: req.requestId };
  }

  // ==========================================================================
  // Precios versionados
  // ==========================================================================
  @Get('products/:id/prices')
  @Roles(UserRole.GENERAL_ADMIN, UserRole.ACCOUNTING)
  @RequirePermissions(PERMISSIONS.CATALOG_READ)
  async listPrices(
    @CurrentEstablishmentId() establishmentId: string,
    @Param('id', new ParseUUIDPipe()) productId: string,
    @Query() query: ListPricesQueryDto,
    @Req() req: AuthenticatedRequest,
  ) {
    const result = await this.catalogService.listProductPrices(
      establishmentId,
      productId,
      query,
    );
    return { ...result, requestId: req.requestId };
  }

  @Post('products/:id/prices')
  @Roles(UserRole.GENERAL_ADMIN)
  @RequirePermissions(PERMISSIONS.CATALOG_MANAGE)
  @Throttle({ default: { ttl: 60_000, limit: 60 } })
  async versionPrice(
    @CurrentUser() actor: AuthenticatedUser,
    @CurrentEstablishmentId() establishmentId: string,
    @Param('id', new ParseUUIDPipe()) productId: string,
    @Body() dto: VersionPriceDto,
    @Req() req: AuthenticatedRequest,
  ) {
    const result = await this.catalogService.versionProductPrice(
      actor,
      establishmentId,
      productId,
      dto,
      this.toMeta(req),
    );
    return { ...result, requestId: req.requestId };
  }

  private toMeta(req: AuthenticatedRequest): CatalogRequestMeta {
    return {
      requestId: req.requestId,
      ipAddress: req.ip,
      userAgent: req.header('user-agent'),
    };
  }
}
package com.example.demo.dto;

import com.alibaba.excel.annotation.ExcelProperty;
import com.alibaba.excel.annotation.write.style.ColumnWidth;
import lombok.Data;

/**
 * Excel 导入模型（用户上传的表格按这里的表头名去匹配列）
 * <p>
 * 表头文字必须和 @ExcelProperty 的 value 完全一致，
 * 否则 EasyExcel 匹配不到，那个字段就是 null。
 */
@Data
@ColumnWidth(20)
public class UserImportDTO {

    @ExcelProperty("用户名")
    private String username;

    @ExcelProperty("密码")
    private String password;

    @ExcelProperty("年龄")
    private Integer age;

    @ExcelProperty("用户类型") // 0=管理员 1=普通用户 2=访客
    private Integer userType;
}

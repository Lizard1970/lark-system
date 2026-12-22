package com.example.lark.common;
/**
 * 业务校验异常：抛出后由全局异常转换器转换为result.fail(msg)
 */
public class BizException extends RuntimeException {
    private static final long serialVersionUID = 1L;

    public BizException(String msg) {
        super(msg);
    }
}